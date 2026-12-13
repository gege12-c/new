/**
 * Moteur des plans automatiques : du début choisi au jour de la course, semaine par semaine.
 *
 * - Phases : base, développement, spécifique, affûtage, semaine de course ; une semaine de
 *   récupération toutes les quatre semaines.
 * - Charge : du volume actuel de l’athlète jusqu’au volume de pointe de son objectif et de son
 *   niveau, en progression régulière.
 * - Séances placées sur les jours disponibles : séances de qualité espacées, sortie longue le jour
 *   choisi, récupération le lendemain.
 * - Adaptation : la semaine suivante se règle sur les retours de la semaine (séance faite ou non,
 *   effort ressenti comparé à l’effort attendu, blessure ou maladie notée au calendrier) ; une
 *   séance jugée trop dure allège les séances de qualité qui suivent dans la semaine.
 *
 * Pur et déterministe : mêmes paramètres, mêmes seuils, mêmes retours → même plan, au caractère près.
 * Les données Strava n’y entrent jamais (accord API Strava §5.4) : seulement les déclarations de
 * l’athlète, les activités des autres sources et les notes du calendrier.
 */
import { addDays, startOfWeek, weekdayIndex, type ISODate } from "@/lib/planning/dates";
import type { SessionObjective, SessionSport, Workout } from "@/lib/workout/schema";
import type { AthleteThresholds } from "@/lib/workout/zones";
import { buildWorkout } from "./blocks";
import { GOAL_LABELS, isTriGoal, planWeeks, raceLabel, SESSIONS_RANGE, type AutoGoal, type AutoPlanParams } from "./goals";
import {
  clamp,
  formatMinutes,
  lighten,
  raceDay,
  raceWeekSessions,
  runRoles,
  runWeek,
  TRI_ROLES,
  triWeek,
  type DraftSession,
  type GoalConfig,
  type Level,
  type Phase,
  type WeekContext,
} from "./sessions";

/** Version du moteur : la changer fait recalculer les séances à venir des plans en cours. */
export const ENGINE_VERSION = 1;

export const PHASE_LABELS: Record<Phase, string> = {
  base: "Base",
  dev: "Développement",
  spe: "Spécifique",
  aff: "Affûtage",
  race: "Semaine de course",
};

const LEVEL_INDEX: Record<AutoPlanParams["level"], Level> = { beginner: 0, intermediate: 1, advanced: 2 };

type Triple = readonly [number, number, number];
const GOALS: Record<Exclude<AutoGoal, "trail">, Omit<GoalConfig, "name" | "elevation">> = {
  "5k": { kind: "run", km: 5, taper: 1, peak: [150, 210, 300], longRun: [60, 70, 80], minWeeks: 4, ...noTri() },
  "10k": { kind: "run", km: 10, taper: 1, peak: [170, 240, 330], longRun: [70, 85, 95], minWeeks: 6, ...noTri() },
  semi: { kind: "run", km: 21.0975, taper: 1, peak: [200, 290, 390], longRun: [95, 110, 125], minWeeks: 8, ...noTri() },
  mara: { kind: "run", km: 42.195, taper: 2, peak: [240, 350, 470], longRun: [135, 155, 170], minWeeks: 12, ...noTri() },
  "tri-s": { kind: "tri", km: 0, taper: 1, peak: [240, 360, 480], longRun: [0, 0, 0], share: [0.22, 0.43, 0.35], longBike: [90, 105, 120], longRunTri: [50, 60, 70], brick: [10, 15, 20], minWeeks: 6 },
  "tri-m": { kind: "tri", km: 0, taper: 1, peak: [300, 480, 600], longRun: [0, 0, 0], share: [0.2, 0.47, 0.33], longBike: [120, 150, 180], longRunTri: [65, 80, 90], brick: [15, 20, 25], minWeeks: 8 },
  "tri-l": { kind: "tri", km: 0, taper: 2, peak: [420, 600, 780], longRun: [0, 0, 0], share: [0.17, 0.53, 0.3], longBike: [180, 225, 270], longRunTri: [85, 100, 115], brick: [20, 30, 40], minWeeks: 12 },
  "tri-xl": { kind: "tri", km: 0, taper: 2, peak: [540, 780, 1000], longRun: [0, 0, 0], share: [0.15, 0.57, 0.28], longBike: [240, 300, 360], longRunTri: [105, 125, 145], brick: [20, 30, 45], minWeeks: 16 },
};

function noTri(): { share: Triple; longBike: Triple; longRunTri: Triple; brick: Triple } {
  return { share: [0, 0, 0], longBike: [0, 0, 0], longRunTri: [0, 0, 0], brick: [0, 0, 0] };
}

const NAMES: Record<AutoGoal, string> = {
  "5k": "5 km",
  "10k": "10 km",
  semi: "semi-marathon",
  mara: "marathon",
  trail: "trail",
  "tri-s": "triathlon S",
  "tri-m": "triathlon M",
  "tri-l": "triathlon L",
  "tri-xl": "Ironman",
};

export function goalConfig(params: Pick<AutoPlanParams, "goal" | "trailKm" | "trailElevation">): GoalConfig {
  if (params.goal !== "trail") return { ...GOALS[params.goal], name: NAMES[params.goal], elevation: 0 };
  const km = clamp(params.trailKm ?? 30, 5, 250);
  const elevation = clamp(params.trailElevation ?? 0, 0, 12000);
  const effort = km + elevation / 100;
  const scale =
    effort <= 30
      ? { taper: 1, peak: [210, 300, 390] as Triple, longRun: [110, 130, 150] as Triple, minWeeks: 6 }
      : effort <= 60
        ? { taper: 2, peak: [270, 390, 510] as Triple, longRun: [150, 180, 210] as Triple, minWeeks: 10 }
        : { taper: 2, peak: [300, 450, 600] as Triple, longRun: [180, 240, 300] as Triple, minWeeks: 14 };
  return { kind: "trail", km, elevation, name: `trail de ${Math.round(km)} km`, ...scale, ...noTri() };
}

interface WeekInfo {
  phase: Phase;
  recovery: boolean;
  /** Rang de la semaine dans sa phase. */
  rank: number;
  progress: number;
  load: number;
}

/** Phases du plan : base, développement, spécifique, affûtage (selon l’objectif), course. */
export function phases(weeks: number, taper: number): WeekInfo[] {
  const out: WeekInfo[] = Array.from({ length: weeks }, () => ({ phase: "race" as Phase, recovery: false, rank: 0, progress: 1, load: 0 }));
  const t = Math.min(taper, Math.max(0, weeks - 2));
  for (let i = 0; i < t; i++) out[weeks - 2 - i].phase = "aff";
  const build = weeks - 1 - t;
  let nb = 0;
  let nd: number;
  let ns: number;
  if (build >= 4) {
    ns = Math.max(2, Math.round(build * 0.3));
    nd = Math.max(1, Math.round(build * 0.35));
    nb = build - ns - nd;
    if (nb < 1) {
      nb = 1;
      nd = Math.max(1, build - ns - 1);
      ns = build - nb - nd;
    }
  } else {
    nd = Math.floor(build / 2);
    ns = build - nd;
  }
  [...Array<Phase>(nb).fill("base"), ...Array<Phase>(nd).fill("dev"), ...Array<Phase>(ns).fill("spe")].forEach((phase, i) => {
    out[i].phase = phase;
  });
  for (let i = 3; i < build - 1; i += 4) out[i].recovery = true;
  const count: Partial<Record<Phase, number>> = {};
  const index: Partial<Record<Phase, number>> = {};
  for (const o of out) count[o.phase] = (count[o.phase] ?? 0) + 1;
  for (const o of out) {
    o.rank = index[o.phase] ?? 0;
    index[o.phase] = o.rank + 1;
    const n = count[o.phase] ?? 1;
    o.progress = n > 1 ? o.rank / (n - 1) : 1;
  }
  return out;
}

type Role = string;

/** Place les séances sur les jours disponibles (0 = lundi). Rend, par séance, son jour et son rang dans la journée. */
export function schedule(roles: Role[], available: number[], longDay: number): { day: number; slot: number }[] {
  const count = Array<number>(7).fill(0);
  const out: { day: number; slot: number }[] = [];
  const hard = new Set<number>();
  const has: number[][] = Array.from({ length: 7 }, () => []);
  const circular = (a: number, b: number) => {
    const d = Math.abs(a - b);
    return Math.min(d, 7 - d);
  };
  const sportOf = (r: Role) => (r.startsWith("SW") ? "swim" : r[0] === "B" ? "bike" : "run");
  const put = (i: number, d: number) => {
    out[i] = { day: d, slot: 0 };
    count[d]++;
    has[d].push(i);
  };
  const free = () => available.filter((d) => !count[d]);
  const best = (candidates: number[], score: (d: number) => number) => candidates.reduce((b, d) => (score(d) > score(b) ? d : b), candidates[0]);
  const distanceToHard = (d: number) => (hard.size ? Math.min(2, ...[...hard].map((h) => circular(h, d))) : 2);
  const QUALITY_PREF = [0, 3, 1, 2, 1, 0, 0];
  const EASY_PREF = [1, 0, 2, 0, 1, 2, 0];
  const long = available.includes(longDay) ? longDay : available.includes(6) ? 6 : available.includes(5) ? 5 : available[available.length - 1];

  roles.forEach((r, i) => {
    if (r === "SL" || r === "BL") {
      put(i, long);
      hard.add(long);
    }
  });
  roles.forEach((r, i) => {
    if (r !== "RL") return;
    let c = free();
    if (!c.length) c = available.filter((d) => count[d] < 2 && d !== long);
    if (!c.length) c = available;
    const other = long === 6 ? 5 : long === 5 ? 6 : -1;
    const d = c.includes(other) ? other : best(c, (x) => distanceToHard(x) * 10 + QUALITY_PREF[x]);
    put(i, d);
    hard.add(d);
  });
  for (const key of ["Q1", "B1", "R1", "Q2", "SW1"]) {
    roles.forEach((r, i) => {
      if (r !== key) return;
      let c = free();
      if (!c.length) c = available.filter((d) => count[d] < 2 && d !== long && !has[d].some((j) => sportOf(roles[j]) === sportOf(r)));
      if (!c.length) c = available.filter((d) => count[d] < 2);
      if (!c.length) c = available;
      put(i, best(c, (x) => distanceToHard(x) * 10 + QUALITY_PREF[x] - (count[x] ? 30 : 0)));
      if (key !== "SW1") hard.add(out[i].day);
    });
  }
  roles.forEach((r, i) => {
    if (out[i]) return;
    let c = free();
    if (!c.length) c = available.filter((d) => count[d] < 2 && !has[d].some((j) => sportOf(roles[j]) === sportOf(r)));
    if (!c.length) c = available.filter((d) => count[d] < 2);
    if (!c.length) c = available;
    const isolation = (d: number) => {
      let m = 3;
      for (let x = 0; x < 7; x++) if (x !== d && count[x]) m = Math.min(m, circular(x, d));
      return m;
    };
    const neighbours = (d: number) => (count[(d + 6) % 7] ? 1 : 0) + (count[(d + 1) % 7] ? 1 : 0);
    put(
      i,
      best(
        c,
        (x) =>
          (count[x] ? -30 : 0) +
          (x === long ? -25 : 0) +
          (r === "REC" && x === (long + 1) % 7 ? 40 : 0) +
          isolation(x) * 3 -
          neighbours(x) * 2 +
          EASY_PREF[x] +
          (hard.has(x) ? -6 : 0) +
          (sportOf(r) === "swim" && count[x] ? 8 : 0),
      ),
    );
  });
  // Deux séances le même jour : la natation d’abord.
  has.forEach((indexes) =>
    indexes
      .sort((a, b) => (sportOf(roles[a]) === "swim" ? 0 : 1) - (sportOf(roles[b]) === "swim" ? 0 : 1))
      .forEach((i, k) => {
        out[i].slot = k;
      }),
  );
  return out;
}

// ---------------------------------------------------------------------------
// Retours de l’athlète
// ---------------------------------------------------------------------------

/** Retour sur une séance du plan : déclaration de l’athlète et activité d’une source autre que Strava. */
export interface SlotFeedback {
  status: "done" | "partial" | "missed";
  /** Effort ressenti déclaré (1 à 10). */
  rpe: number | null;
  /** Durée réalisée (minutes), quand une activité (hors Strava) est rattachée. */
  minutes: number | null;
  /**
   * Ce que prévoyait la séance écrite au calendrier : durée (minutes) et effort attendu. Les retours
   * se lisent par rapport à la séance que l’athlète avait sous les yeux.
   */
  planned?: { minutes: number | null; expectedRpe: number | null };
}

export interface CalendarFlag {
  kind: "unavailable" | "sick" | "injured";
  start: ISODate;
  end: ISODate;
}

export interface PlanFeedback {
  slots: Record<string, SlotFeedback>;
  notes: CalendarFlag[];
}

export const NO_FEEDBACK: PlanFeedback = { slots: {}, notes: [] };

export type Feel = "too_hard" | "hard" | "ok" | "too_easy";

/** Effort attendu de la séance telle qu’elle était au calendrier, sinon celui du plan. */
const expectedOf = (fb: SlotFeedback, fallback: number | null) => (fb.planned ? fb.planned.expectedRpe : fallback);

/** Effort déclaré comparé à l’effort attendu pour la séance. */
export function feelOf(rpe: number | null | undefined, expected: number | null): Feel | null {
  if (rpe == null || expected == null) return null;
  const diff = rpe - expected;
  if (diff >= 2.5) return "too_hard";
  if (diff >= 1.5) return "hard";
  if (diff <= -2.5) return "too_easy";
  return "ok";
}

export interface WeekAdaptation {
  factor: number;
  easier: boolean;
  reason: string;
}

// ---------------------------------------------------------------------------
// Plan
// ---------------------------------------------------------------------------

export interface AutoSession {
  /** Clé stable de la séance dans le plan (semaine et rôle) : « w03-q1-1 ». */
  slot: string;
  week: number;
  date: ISODate;
  sport: SessionSport;
  title: string;
  objective: SessionObjective;
  description: string;
  content: Workout;
  minutes: number;
  key: boolean;
  expectedRpe: number | null;
  test?: "vma" | "css";
  race?: boolean;
  light?: "pain" | "hard";
}

export interface AutoWeek {
  index: number;
  monday: ISODate;
  phase: Phase;
  recovery: boolean;
  /** Volume prévu (minutes), course exclue. */
  minutes: number;
  /** Adaptation appliquée à cette semaine, d’après la précédente. */
  adaptation: WeekAdaptation | null;
  /** Part du temps prévu réalisée (séances renseignées), quand assez de séances sont renseignées. */
  completion: number | null;
  /** Séances retirées : jours indisponibles. */
  skipped: number;
  sessions: AutoSession[];
}

export interface AutoPlan {
  weeks: AutoWeek[];
  sessions: AutoSession[];
  sessionsPerWeek: number;
  peakMinutes: number;
  warnings: string[];
}

export interface PlanInputs {
  params: AutoPlanParams;
  /** Seuils de l’athlète en vigueur (pour les cibles et le dimensionnement des séances). */
  thresholds: AthleteThresholds;
  feedback?: PlanFeedback;
}

const pad = (n: number) => String(n).padStart(2, "0");
const DEFAULT_CSS: Record<Level, number> = { 0: 150, 1: 120, 2: 100 };

function covers(note: CalendarFlag, date: ISODate) {
  return note.start <= date && date <= note.end;
}
function overlaps(note: CalendarFlag, from: ISODate, to: ISODate) {
  return note.start <= to && note.end >= from;
}

function describe(s: DraftSession): string {
  const parts = [s.why];
  if (s.feel) parts.push(`Ressenti attendu : ${s.feel}`);
  if (s.tip) parts.push(`Conseil : ${s.tip}`);
  return parts.filter(Boolean).join("\n\n");
}

export function buildAutoPlan({ params, thresholds, feedback = NO_FEEDBACK }: PlanInputs): AutoPlan {
  const g = goalConfig(params);
  const level = LEVEL_INDEX[params.level];
  const tri = isTriGoal(params.goal);
  const start = params.startDate;
  const race = params.raceDate;
  const firstMonday = startOfWeek(start);
  const W = planWeeks(start, race);
  const available = [...new Set(params.days)].filter((d) => d >= 0 && d < 7).sort((a, b) => a - b);
  const warnings: string[] = [];
  const [minSessions, maxSessions] = tri ? SESSIONS_RANGE.tri : SESSIONS_RANGE.run;
  const nmax = Math.min(maxSessions, tri ? available.length * 2 : available.length);
  if (params.sessionsPerWeek > nmax) warnings.push(`Avec ${available.length} jours disponibles, le plan compte ${nmax} séances par semaine.`);
  const n = clamp(params.sessionsPerWeek, minSessions, Math.max(minSessions, nmax));
  const roles: Role[] = tri ? TRI_ROLES[n] : runRoles(n, level);
  const placement = schedule(roles, available, params.longDay);
  const info = phases(W, g.taper);

  const hasRunThreshold = Boolean(thresholds.run?.thresholdPaceSPerKm);
  const hasCss = Boolean(thresholds.swim?.cssSPer100m);
  const liveRunKmh = hasRunThreshold ? 3600 / thresholds.run!.thresholdPaceSPerKm! : params.refRunKmh;
  const css = thresholds.swim?.cssSPer100m ?? DEFAULT_CSS[level];

  // Charge : du volume actuel au volume de pointe.
  const easyKmh = params.refRunKmh * 0.8;
  const current = tri ? params.weeklyVolume * 60 : (params.weeklyVolume / easyKmh) * 60;
  const S0 = Math.max(current, tri ? [180, 270, 360][level] : [60, 100, 150][level]);
  const building = info.filter((o) => (o.phase === "base" || o.phase === "dev" || o.phase === "spe") && !o.recovery).length;
  const P = Math.max(S0, Math.min(Math.max(g.peak[level], S0), S0 * Math.pow([1.06, 1.08, 1.08][level], Math.max(0, building - 1))));
  let li = 0;
  let previous = S0;
  for (const o of info) {
    if (o.phase === "race" || o.phase === "aff") continue;
    if (o.recovery) o.load = previous * 0.72;
    else {
      o.load = building > 1 ? S0 * Math.pow(P / S0, li / (building - 1)) : P;
      li++;
      previous = o.load;
    }
  }
  const taper = info.filter((o) => o.phase === "aff");
  taper.forEach((o, i) => {
    o.load = P * (taper.length > 1 ? [0.8, 0.6][i] : 0.7);
  });

  if (W < g.minWeeks) warnings.push(`Délai court : ${W} semaines pour préparer votre ${g.name}, l’idéal est d’au moins ${g.minWeeks}. Le plan est condensé.`);
  const runWalkWeeks = !tri && level === 0 && params.weeklyVolume < 8;
  if (runWalkWeeks) warnings.push("Vous débutez : les premières semaines alternent course et marche.");
  if (tri && level === 0 && params.goal === "tri-xl") {
    warnings.push("Un Ironman demande en général plusieurs saisons d’expérience : pour une première saison, un format plus court est plus sûr.");
  }

  const label = raceLabel(params);
  const unwell = feedback.notes.filter((note) => note.kind === "sick" || note.kind === "injured");
  const unavailable = feedback.notes.filter((note) => note.kind === "unavailable");
  const weeks: AutoWeek[] = [];
  let next: WeekAdaptation = { factor: 1, easier: false, reason: "" };

  for (let w = 0; w < W; w++) {
    const o = info[w];
    const monday = addDays(firstMonday, 7 * w);
    const sunday = addDays(monday, 6);
    const raceWeek = o.phase === "race";
    const c: WeekContext = {
      goal: params.goal,
      hasRunThreshold,
      hasCss,
      g,
      level,
      phase: o.phase,
      progress: o.progress,
      recovery: o.recovery,
      load: o.load,
      factor: raceWeek ? 1 : next.factor,
      easier: !raceWeek && next.easier,
      weekIndex: w,
      runKmh: liveRunKmh,
      css,
      runWalk: runWalkWeeks && w < 6,
      test: !tri && level > 0 && (o.phase === "base" || o.phase === "dev" || o.phase === "spe") && ((w === 0 && !hasRunThreshold) || (W >= 12 && o.phase === "spe" && o.rank === 0)),
      testCss: tri && level > 0 && w === 0 && !hasCss,
    };
    const adaptation = c.factor !== 1 || c.easier ? { factor: c.factor, easier: c.easier, reason: next.reason } : null;

    let list: (DraftSession & { day: number; slotIndex: number; slot: string })[] = [];
    if (raceWeek) {
      const raceDayIndex = weekdayIndex(race);
      const limit = Math.max(0, Math.min(tri ? 5 : 4, n - 1));
      raceWeekSessions(c)
        .map((x) => ({ ...x, day: raceDayIndex + x.offset }))
        .filter((x) => x.day >= 0 && available.includes(x.day))
        .sort((a, b) => a.priority - b.priority)
        .slice(0, limit)
        .forEach((x) => {
          const s = x.build();
          if (s) list.push({ ...s, day: x.day, slotIndex: 0, slot: `w${pad(w)}-rw${x.priority}` });
        });
      list.push({ ...raceDay(c, label), day: raceDayIndex, slotIndex: 0, slot: `w${pad(w)}-race` });
    } else {
      const built = tri ? triWeek(c, roles as Parameters<typeof triWeek>[1]) : runWeek(c, roles as Parameters<typeof runWeek>[1]);
      const seen: Record<string, number> = {};
      roles.forEach((role, i) => {
        seen[role] = (seen[role] ?? 0) + 1;
        list.push({ ...built[i], day: placement[i].day, slotIndex: placement[i].slot, slot: `w${pad(w)}-${role.toLowerCase()}-${seen[role]}` });
      });
    }

    let skipped = 0;
    list = list
      .map((s) => ({ ...s, date: addDays(monday, s.day) }))
      .filter((s) => s.date >= start && s.date <= race)
      .filter((s) => {
        const off = !s.race && unavailable.some((note) => covers(note, s.date));
        if (off) skipped++;
        return !off;
      })
      .sort((a, b) => a.day - b.day || a.slotIndex - b.slotIndex);

    // Allègement dans la semaine : blessure ou maladie notée, ou séance précédente jugée trop dure.
    let hurt = false;
    const sessions: AutoSession[] = [];
    for (const raw of list as (DraftSession & { day: number; slotIndex: number; slot: string; date: ISODate })[]) {
      let s: DraftSession = raw;
      if (!s.race) {
        const unwellToday = unwell.some((note) => covers(note, raw.date));
        const unwellBefore = raw.date > monday && unwell.some((note) => overlaps(note, monday, addDays(raw.date, -1)));
        if (unwellToday) s = lighten(s, c, "pain");
        else if (s.key && !s.test && (unwellBefore || hurt)) s = lighten(s, c, unwellBefore ? "pain" : "hard");
      }
      const fb = feedback.slots[raw.slot];
      if (fb && fb.status !== "missed" && !s.test && feelOf(fb.rpe, expectedOf(fb, s.expectedRpe)) === "too_hard") hurt = true;
      sessions.push({
        slot: raw.slot,
        week: w,
        date: raw.date,
        sport: s.sport,
        title: s.title,
        objective: s.objective,
        description: describe(s),
        content: buildWorkout(s.segments),
        minutes: s.minutes,
        key: s.key,
        expectedRpe: s.expectedRpe,
        ...(s.test ? { test: s.test } : {}),
        ...(s.race ? { race: true } : {}),
        ...(s.light ? { light: s.light } : {}),
      });
    }

    // Bilan de la semaine → réglage de la suivante.
    const stats = { tooHard: 0, hard: 0, tooEasy: 0, missed: 0, planned: 0, evaluated: 0, done: 0, count: 0 };
    for (const s of sessions) {
      if (s.race) continue;
      const fb = feedback.slots[s.slot];
      const planned = fb?.planned?.minutes ?? s.minutes;
      stats.count++;
      stats.planned += planned;
      if (!fb) continue;
      stats.evaluated += planned;
      if (fb.status === "missed") {
        stats.missed++;
        continue;
      }
      stats.done += fb.minutes != null ? Math.min(fb.minutes, planned * 1.3) : fb.status === "partial" ? planned * 0.5 : planned;
      if (s.test) continue;
      const feel = feelOf(fb.rpe, expectedOf(fb, s.expectedRpe));
      if (feel === "too_hard") stats.tooHard++;
      else if (feel === "hard") stats.hard++;
      else if (feel === "too_easy") stats.tooEasy++;
    }
    const pain = unwell.some((note) => overlaps(note, monday, sunday));
    const completion = stats.planned && stats.evaluated >= stats.planned * 0.5 ? stats.done / stats.evaluated : null;
    let factor = 1;
    let easier = false;
    let reason = "";
    if (pain || stats.tooHard >= 2) {
      factor = 0.8;
      easier = true;
      reason = pain ? "une blessure ou une maladie est notée dans votre calendrier" : "deux séances jugées trop dures";
    } else if (stats.tooHard === 1 || stats.hard >= 3) {
      factor = 0.9;
      reason = stats.tooHard ? "une séance jugée trop dure" : "plusieurs séances jugées dures";
    }
    if (completion !== null && completion < 0.8 && factor > (completion < 0.6 ? 0.85 : 0.92)) {
      factor = completion < 0.6 ? 0.85 : 0.92;
      reason = `vous avez fait ${Math.round(completion * 100)} % du temps prévu`;
    }
    if (factor === 1 && stats.missed >= 2 && stats.missed * 2 >= stats.count) {
      factor = 0.9;
      reason = "plusieurs séances manquées : on ne rattrape pas, on reprend en douceur";
    }
    if (factor === 1 && stats.tooEasy >= 2 && !stats.hard && !stats.tooHard && !stats.missed && (completion === null || completion >= 0.9)) {
      factor = 1.05;
      reason = "vos séances semblaient trop faciles";
    }
    next = { factor, easier, reason };

    weeks.push({
      index: w,
      monday,
      phase: o.phase,
      recovery: o.recovery,
      minutes: sessions.filter((s) => !s.race).reduce((sum, s) => sum + s.minutes, 0),
      adaptation,
      completion,
      skipped,
      sessions,
    });
  }

  return {
    weeks,
    sessions: weeks.flatMap((w) => w.sessions),
    sessionsPerWeek: n,
    peakMinutes: Math.max(0, ...weeks.map((w) => w.minutes)),
    warnings,
  };
}

/** Phrase d’adaptation lisible : « Semaine allégée de 10 % : une séance jugée trop dure. » */
export function adaptationText(a: WeekAdaptation): string {
  const pct = Math.round(Math.abs(1 - a.factor) * 100);
  const head = a.factor > 1 ? `Semaine renforcée de ${pct} %` : a.factor < 1 ? `Semaine allégée de ${pct} %` : "Séances plus faciles";
  const more = a.easier && a.factor < 1 ? ", séances plus faciles" : "";
  return `${head}${more} : ${a.reason}.`;
}

export const weekVolumeText = (minutes: number) => (minutes ? formatMinutes(minutes) : "—");
export { GOAL_LABELS };
