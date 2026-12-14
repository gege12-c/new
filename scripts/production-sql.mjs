#!/usr/bin/env node
/**
 * Fichiers SQL de mise à jour de la base de production : toutes les migrations du dépôt absentes
 * de supabase/production/applied.txt, dans l'ordre, réparties en parties de moins de 19 000
 * caractères (supabase/production/pending-1.sql, pending-2.sql…). Chaque partie est une seule
 * transaction (tout ou rien) qui finit par inscrire ses migrations dans
 * supabase_migrations.schema_migrations ; elle refuse de s'appliquer deux fois, ou avant la
 * partie précédente.
 *
 *   node scripts/production-sql.mjs           écrit les parties
 *   node scripts/production-sql.mjs --check   échoue si elles ne sont pas à jour
 *
 * Pourquoi des parties compactes : un collage depuis un téléphone coupe le texte à 20 000
 * caractères (constaté le 14 décembre 2026), et certains collages ajoutent à chaque ligne
 * l'indentation de la précédente. Les parties n'ont donc ni commentaire, ni indentation, ni
 * ligne vide (rien de tout cela ne compte en SQL ni en PL/pgSQL), et restent sous la limite.
 * Elles sont régénérées, jamais éditées à la main.
 */
import { readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const MIGRATIONS = path.join(ROOT, "supabase/migrations");
const PRODUCTION = path.join(ROOT, "supabase/production");
const APPLIED = path.join(PRODUCTION, "applied.txt");

/** Taille maximale d'une partie, sous les 20 000 caractères qu'un téléphone laisse coller. */
export const PART_LIMIT = 19000;
export const PART_FILE = /^pending(-\d+)?\.sql$/;
export const partPath = (index) => path.join(PRODUCTION, `pending-${index}.sql`);

export function appliedVersions() {
  return readFileSync(APPLIED, "utf8")
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#"));
}

export function pendingMigrations() {
  const applied = new Set(appliedVersions());
  return readdirSync(MIGRATIONS)
    .filter((file) => /^\d{14}_[a-z0-9_]+\.sql$/.test(file))
    .sort()
    .map((file) => ({ file, version: file.slice(0, 14), name: file.slice(15, -4) }))
    .filter((m) => !applied.has(m.version));
}

/**
 * Retire les commentaires, l'indentation, les blancs de fin de ligne et les lignes vides. Les
 * chaînes entre apostrophes (ou guillemets) restent intactes ; une chaîne écrite sur plusieurs
 * lignes arrête le script, car son indentation compterait. Les corps de fonction entre dollars
 * sont du code : on y suit aussi les chaînes et les commentaires.
 */
export function compactSql(sql) {
  let out = "";
  let quote = null; // "'" ou '"' ouvert
  let escapes = false; // chaîne E'…' : la barre oblique protège le caractère suivant
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    const next = sql[i + 1];
    if (quote) {
      if (c === "\n") throw new Error(`Chaîne sur plusieurs lignes près de « ${out.slice(-40).trim()} » : son indentation compterait, à réécrire.`);
      out += c;
      if (escapes && c === "\\") {
        out += next ?? "";
        i++;
      } else if (c === quote && next === quote) {
        out += next;
        i++;
      } else if (c === quote) {
        quote = null;
      }
    } else if (c === "-" && next === "-") {
      while (i + 1 < sql.length && sql[i + 1] !== "\n") i++;
    } else if (c === "/" && next === "*") {
      let depth = 1;
      i += 2;
      while (i < sql.length && depth) {
        if (sql[i] === "*" && sql[i + 1] === "/") {
          depth--;
          i += 2;
        } else if (sql[i] === "/" && sql[i + 1] === "*") {
          depth++;
          i += 2;
        } else {
          i++;
        }
      }
      i--;
      out += " ";
    } else {
      if (c === "'" || c === '"') {
        escapes = c === "'" && /[eE]/.test(sql[i - 1] ?? "") && !/[A-Za-z0-9_]/.test(sql[i - 2] ?? "");
        quote = c;
      }
      out += c;
    }
  }
  if (quote) throw new Error("Chaîne non refermée en fin de migration.");
  return out
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .join("\n");
}

const quoteList = (versions) => versions.map((v) => `'${v}'`).join(", ");

function partSql(index, count, migrations, previous) {
  const versions = migrations.map((m) => m.version);
  return [
    `-- TriCoach : mise à jour de la base de production, partie ${index} sur ${count} (${migrations.map((m) => m.file).join(", ")}).`,
    "-- Supabase > SQL Editor > New query : collez tout le fichier, puis Run. Une partie à la fois, dans l'ordre. Tout ou rien.",
    "begin;",
    "do $$",
    "begin",
    `if exists (select 1 from supabase_migrations.schema_migrations where version in (${quoteList(versions)})) then`,
    `raise exception 'TriCoach : partie ${index} déjà appliquée (migration already exists). Rien n''a été modifié.';`,
    "end if;",
    ...(previous
      ? [
          `if not exists (select 1 from supabase_migrations.schema_migrations where version = '${previous}') then`,
          index > 1
            ? `raise exception 'TriCoach : appliquez d''abord la partie ${index - 1}. Rien n''a été modifié.';`
            : `raise exception 'TriCoach : la base n''est pas au niveau attendu (${previous} absente). Rien n''a été modifié.';`,
          "end if;",
        ]
      : []),
    "end;",
    "$$;",
    ...migrations.map((m) => compactSql(readFileSync(path.join(MIGRATIONS, m.file), "utf8"))),
    "insert into supabase_migrations.schema_migrations (version, name)",
    `values ${migrations.map((m) => `('${m.version}', '${m.name}')`).join(", ")}`,
    "on conflict (version) do nothing;",
    "commit;",
    "",
  ].join("\n");
}

/** Parties attendues, dans l'ordre : [{ file, sql }], vide s'il n'y a rien à appliquer. */
export function buildPendingParts() {
  const pending = pendingMigrations();
  if (!pending.length) return [];
  // Regroupe les migrations entières, dans l'ordre, tant que la partie reste sous la limite.
  const groups = [];
  for (const migration of pending) {
    const last = groups.at(-1);
    if (last && partSql(1, 9, [...last, migration], "00000000000000").length <= PART_LIMIT) last.push(migration);
    else groups.push([migration]);
  }
  const applied = appliedVersions().sort();
  return groups.map((group, i) => {
    const previous = i === 0 ? applied.at(-1) : groups[i - 1].at(-1).version;
    const sql = partSql(i + 1, groups.length, group, previous);
    if (sql.length > PART_LIMIT) {
      throw new Error(`${group[0].file} : ${sql.length} caractères une fois compactée, au-delà de ${PART_LIMIT}. Découpez la migration.`);
    }
    return { file: `pending-${i + 1}.sql`, sql };
  });
}

export function existingParts() {
  return readdirSync(PRODUCTION)
    .filter((file) => PART_FILE.test(file))
    .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const expected = buildPendingParts();
  const current = existingParts();
  const upToDate =
    current.length === expected.length && expected.every((part, i) => current[i] === part.file && readFileSync(path.join(PRODUCTION, part.file), "utf8") === part.sql);
  if (process.argv.includes("--check")) {
    if (!upToDate) {
      console.error("supabase/production/pending-*.sql ne sont pas à jour : lancez node scripts/production-sql.mjs");
      process.exit(1);
    }
    console.log(expected.length ? `Parties à jour : ${expected.map((p) => p.file).join(", ")}.` : "Aucune migration en attente.");
  } else {
    for (const file of current) rmSync(path.join(PRODUCTION, file));
    for (const part of expected) writeFileSync(path.join(PRODUCTION, part.file), part.sql);
    console.log(
      expected.length
        ? `Parties écrites : ${expected.map((p) => `${p.file} (${p.sql.length} caractères)`).join(", ")}.`
        : "Aucune migration en attente pour la production.",
    );
  }
}
