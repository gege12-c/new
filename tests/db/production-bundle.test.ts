/**
 * Les fichiers de mise à jour de la production (supabase/production/pending-1.sql, pending-2.sql…)
 * sont à jour, tiennent chacun dans un collage depuis un téléphone (moins de 20 000 caractères),
 * et s'appliquent dans l'ordre sur une base au niveau de la production actuelle, chacun tout ou
 * rien, sans pouvoir être appliqués deux fois ni dans le désordre.
 */
import { execFileSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { afterAll, beforeAll, describe, expect, inject, it } from "vitest";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const PRODUCTION = path.join(ROOT, "supabase/production");
const SCRIPT = path.join(ROOT, "scripts/production-sql.mjs");
const SHIMS = [path.join(ROOT, "supabase/shims/platform.sql"), path.join(ROOT, "tests/db/supabase-shim.sql")];
const PARTS = readdirSync(PRODUCTION)
  .filter((f) => /^pending-\d+\.sql$/.test(f))
  .sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
const read = (file: string) => readFileSync(path.join(PRODUCTION, file), "utf8");
const dbName = `bundle_${Date.now()}`;
let admin: pg.Client;
let client: pg.Client;

function urlFor(database: string) {
  const url = new URL(inject("databaseUrl"));
  url.pathname = `/${database}`;
  return url.toString();
}

const applied = readFileSync(path.join(PRODUCTION, "applied.txt"), "utf8")
  .split("\n")
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith("#"));

const recorded = async () => (await client.query("select version from supabase_migrations.schema_migrations order by version")).rows.map((r) => r.version as string);

/** Applique un fichier comme le fait l'éditeur SQL : en une requête ; en cas d'échec, la transaction est annulée. */
async function paste(file: string) {
  try {
    await client.query(read(file));
  } catch (error) {
    await client.query("rollback").catch(() => undefined);
    throw error;
  }
}

/** compactSql, appelé comme le script (fichier .mjs sans types). */
const compact = (sql: string) =>
  execFileSync("node", ["--input-type=module", "-e", `import { compactSql } from ${JSON.stringify(SCRIPT)}; process.stdout.write(compactSql(${JSON.stringify(sql)}));`], {
    stdio: "pipe",
  }).toString();

beforeAll(async () => {
  admin = new pg.Client({ connectionString: urlFor("postgres") });
  await admin.connect();
  await admin.query(`create database ${dbName}`);
  client = new pg.Client({ connectionString: urlFor(dbName) });
  await client.connect();
  // Base au niveau de la production : couche Supabase, migrations déjà appliquées, registre des migrations.
  for (const shim of SHIMS) await client.query(readFileSync(shim, "utf8"));
  const files = readdirSync(path.join(ROOT, "supabase/migrations")).sort();
  for (const file of files.filter((f) => applied.includes(f.slice(0, 14)))) {
    await client.query(readFileSync(path.join(ROOT, "supabase/migrations", file), "utf8"));
  }
  await client.query("create schema supabase_migrations; create table supabase_migrations.schema_migrations (version text primary key, statements text[], name text)");
  await client.query("insert into supabase_migrations.schema_migrations (version) select unnest($1::text[])", [applied]);
});

afterAll(async () => {
  await client?.end();
  await admin?.query(`drop database if exists ${dbName} with (force)`);
  await admin?.end();
});

describe("mise à jour de la production", () => {
  it("les parties sont à jour par rapport aux migrations", () => {
    expect(() => execFileSync("node", [SCRIPT, "--check"], { stdio: "pipe" })).not.toThrow();
  });

  it("chaque partie tient dans un collage depuis un téléphone (coupé à 20 000 caractères)", () => {
    for (const file of PARTS) expect(read(file).length, file).toBeLessThanOrEqual(19000);
  });

  it("résiste à un collage qui ajoute l'indentation de la ligne précédente", () => {
    // Collage fautif observé le 14 décembre 2026 : chaque ligne reçoit en plus l'indentation de la
    // précédente. Sans indentation, le texte arrive intact.
    for (const file of PARTS) {
      const sql = read(file);
      let indent = "";
      const pasted = sql
        .split("\n")
        .map((line) => {
          const own = /^[ \t]*/.exec(line)![0];
          indent += own;
          return indent + line.slice(own.length);
        })
        .join("\n");
      expect(pasted, file).toBe(sql);
    }
  });

  it("compacte sans toucher aux chaînes, et refuse une chaîne écrite sur plusieurs lignes", () => {
    expect(compact("create function f() returns text language sql as $$\n  /* doc\n  sur deux lignes */\n  select 'l''athlète -- pas un commentaire' -- l'apostrophe d'un commentaire\n$$;\n\n")).toBe(
      "create function f() returns text language sql as $$\nselect 'l''athlète -- pas un commentaire'\n$$;",
    );
    expect(() => compact("select 'deux\n  lignes';")).toThrow(/plusieurs lignes/);
    expect(() => compact("select E'\\' deux\n  lignes';")).toThrow(/plusieurs lignes/);
  });

  it.runIf(PARTS.length > 1)("une partie collée avant la précédente est refusée, sans rien modifier", async () => {
    const before = await recorded();
    await expect(paste(PARTS[1])).rejects.toThrow(/appliquez d'abord la partie 1/);
    expect(await recorded()).toEqual(before);
  });

  it.runIf(PARTS.length > 0)("s'appliquent dans l'ordre, chacune refusée si on la colle une seconde fois", async () => {
    const pending: string[] = [];
    for (const file of PARTS) {
      await paste(file);
      pending.push(...[...read(file).matchAll(/\('(\d{14})', '[a-z0-9_]+'\)/g)].map((m) => m[1]));
      const after = await recorded();
      await expect(paste(file)).rejects.toThrow(/déjà appliquée \(migration already exists\)/);
      expect(await recorded()).toEqual(after);
    }
    expect(await recorded()).toEqual([...applied, ...pending].sort());
    const tables = await client.query("select to_regclass('public.activities') as a, to_regclass('public.workout_exports') as e");
    expect(tables.rows[0]).toEqual({ a: "activities", e: "workout_exports" });
  });
});
