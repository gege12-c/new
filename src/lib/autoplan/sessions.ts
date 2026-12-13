/**
 * Séances des plans automatiques : course à pied, trail, triathlon, semaine de course et séances
 * allégées. Chaque séance donne son déroulé au format interne, sa durée prévue (pour la charge de
 * la semaine), l’effort ressenti attendu (pour lire les retours de l’athlète) et ses consignes.
 */
import type { SessionObjective, SessionSport } from "@/lib/workout/schema";
import {
  bikeTargets,
  buildWorkout,
  meters,
  minutes,
  repeat,
  runTarget,
  seconds,
  step,
  swimTarget,
  type SegmentSpec,
  type Spec,
  type TargetContext,
} from "./blocks";
import type { AutoGoal, TriGoal } from "./goals";

export type Phase = "base" | "dev" | "spe" | "aff" | "race";
export type Level = 0 | 1 | 2;

/** Ce qui caractérise l’objectif : volume visé, sorties longues, part de chaque discipline… */
export interface GoalConfig {
  kind: "run" | "trail" | "tri";
  /** Nom court, dans une phrase (« votre semi-marathon »). */
  name: string;
  km: number;
  /** Dénivelé positif (trail). */
  elevation: number;
  taper: number;
  /** Volume de pointe par niveau (minutes par semaine). */
  peak: readonly [number, number, number];
  /** Sortie longue maximale par niveau (minutes) — course à pied et trail. */
  longRun: readonly [number, number, number];
  /** Triathlon : part de la natation, du vélo et de la course dans le volume. */
  share: readonly [number, number, number];
  longBike: readonly [number, number, number];
  longRunTri: readonly [number, number, number];
  brick: readonly [number, number, number];
  minWeeks: number;
}

/** Contexte d’une semaine : phase, charge, adaptation, références de vitesse. */
export interface WeekContext extends TargetContext {
  g: GoalConfig;
  level: Level;
  phase: Phase;
  /** Avancement dans la phase, de 0 à 1. */
  progress: number;
  recovery: boolean;
  /** Charge prévue de la semaine (minutes), avant adaptation. */
  load: number;
  /** Facteur d’adaptation de la semaine (1 : pas d’adaptation). */
  factor: number;
  /** Semaine allégée : les séances de qualité deviennent plus faciles. */
  easier: boolean;
  weekIndex: number;
  /** Vitesse au seuil (km/h) pour convertir une distance en durée. */
  runKmh: number;
  /** CSS (s/100 m) pour dimensionner les séances de natation. */
  css: number;
  /** Course-marche (débutant au faible volume, premières semaines). */
  runWalk: boolean;
  /** Test de VMA cette semaine (première séance de qualité). */
  test: boolean;
  /** Test de natation (CSS) cette semaine. */
  testCss: boolean;
}

export interface DraftSession {
  sport: SessionSport;
  title: string;
  objective: SessionObjective;
  segments: SegmentSpec[];
  /** Durée prévue (minutes), pour la charge et les bilans. */
  minutes: number;
  key: boolean;
  /** Effort ressenti attendu pour toute la séance (1 à 10) ; null pour un test ou la course. */
  expectedRpe: number | null;
  why: string;
  feel: string;
  tip?: string;
  test?: "vma" | "css";
  race?: boolean;
  light?: "pain" | "hard";
}

export const clamp = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x));
/** Arrondi à 5 minutes, 5 minutes au moins. */
export const r5 = (x: number) => Math.max(5, Math.round(x / 5) * 5);
const half = (x: number) => Math.max(0.5, Math.round(x * 2) / 2);

export function formatMinutes(total: number): string {
  const m = Math.round(total);
  const h = Math.floor(m / 60);
  const rest = m % 60;
  if (!h) return `${rest} min`;
  return rest ? `${h} h ${String(rest).padStart(2, "0")}` : `${h} h`;
}
const formatKm = (km: number) => (km < 1 ? `${Math.round(km * 1000)} m` : `${String(km).replace(".", ",")} km`);

const WHY = {
  ef: "Construit votre endurance sans fatigue : c’est la base de tout.",
  rec: "Fait circuler le sang pour mieux récupérer. Allez plus lentement que vous ne le pensez.",
  runWalk: "Alterner course et marche habitue le corps en douceur, sans se blesser.",
  fartlek: "Des accélérations courtes pour réveiller la vitesse, sans se mettre dans le rouge.",
  vma: "Développe votre « moteur » : la vitesse maximale aérobie. Les récupérations comptent autant que les efforts.",
  vmal: "Des efforts plus longs à haute vitesse, pour courir plus vite plus longtemps.",
  seuil: "Apprend au corps à tenir longtemps une allure soutenue.",
  racePace: "Mémorise l’allure exacte de votre course pour la tenir sans y penser.",
  trailPace: "Prépare les jambes aux montées de la course, à l’effort du jour J.",
  hills: "Renforce les jambes et la foulée : indispensable en trail, utile partout.",
  reminder: "Garde de la vitesse pendant que le corps se repose avant la course.",
  long: "Habitue le corps à durer. Restez facile et régulier du début à la fin.",
  longTrail: "Habitue les jambes au terrain et au dénivelé, à allure facile.",
  test: "Mesure votre forme pour calculer vos allures. Donnez-vous à fond, mais de façon régulière.",
  testCss: "Mesure votre vitesse critique en natation (CSS) pour calculer vos allures.",
  swimTech: "Améliore la technique : en natation, c’est ce qui fait gagner le plus de temps.",
  swimCss: "Travail à la vitesse critique, l’allure clé du triathlète en natation.",
  swimRace: "Habitue à l’allure de course sur des distances plus longues.",
  swimEn: "Construit l’endurance dans l’eau, sans forcer.",
  bikeCadence: "Pédaler vite et souple rend le coup de pédale plus efficace.",
  bikeTempo: "Un effort modéré et régulier pour bâtir l’endurance.",
  bikeSs: "Le meilleur rapport effort / progrès à vélo : soutenu mais tenable.",
  bikeRace: "Travaille l’effort exact que vous tiendrez le jour de la course.",
  bikeEn: "Du volume facile pour renforcer l’endurance sans fatigue.",
  bikeLong: "La sortie clé de la semaine : l’endurance à vélo se construit ici.",
  brick: "Courir juste après le vélo habitue les jambes à la transition.",
  triRun: "Apprend à courir à l’allure du triathlon, même fatigué.",
  activation: "Une séance courte pour garder des jambes vives avant la course.",
  eve: "Un petit footing la veille pour se sentir prêt.",
} as const;

const FEEL = {
  ef: "facile, vous pouvez parler en faisant des phrases (3 à 4 sur 10).",
  rec: "très facile (2 sur 10).",
  a10: "soutenu mais contrôlé (6 à 7 sur 10).",
  seuil: "soutenu, quelques mots seulement (7 sur 10).",
  vma: "très dur pendant l’effort, puis bien récupérer (9 sur 10).",
  racePace: "l’allure de la course, régulière et contrôlée.",
  tempo: "modéré, phrases courtes (5 à 6 sur 10).",
  test: "à fond, mais régulier du début à la fin (9 sur 10).",
} as const;

/** Effort ressenti attendu pour toute la séance (RPE de séance). */
const RPE = { rec: 2, easy: 3, long: 4, tempo: 5, hard: 6.5, max: 7.5 } as const;

function session(
  sport: SessionSport,
  title: string,
  objective: SessionObjective,
  segments: SegmentSpec[],
  minutesPlanned: number,
  extra: Omit<DraftSession, "sport" | "title" | "objective" | "segments" | "minutes" | "key" | "expectedRpe" | "why" | "feel"> &
    Partial<Pick<DraftSession, "key" | "expectedRpe" | "why" | "feel">>,
): DraftSession {
  return {
    sport,
    title,
    objective,
    segments,
    minutes: Math.round(minutesPlanned),
    key: false,
    expectedRpe: RPE.easy,
    why: "",
    feel: "",
    ...extra,
  };
}

const run = (steps: Spec[]): SegmentSpec[] => [{ sport: "run", steps }];

// ---------------------------------------------------------------------------
// Course à pied et trail
// ---------------------------------------------------------------------------

const warmup = (c: WeekContext, m: number) => step("warmup", minutes(m), runTarget(c, "ef"), "Échauffement en endurance");
const cooldown = (c: WeekContext, m: number) => step("cooldown", minutes(m), runTarget(c, "rec"), "Retour au calme, très facile");
const jog = (c: WeekContext, m: number) => step("recovery", minutes(m), runTarget(c, "rec"), "Trot");

function runWalk(c: WeekContext, m: number, title = "Course-marche"): DraftSession {
  const runMin = Math.min(8, 2 + c.weekIndex);
  const walkMin = c.weekIndex < 2 ? 2 : 1;
  const reps = Math.max(3, Math.floor((m - 10) / (runMin + walkMin)));
  return session(
    "run",
    title,
    "endurance",
    run([
      step("warmup", minutes(5), runTarget(c, "walk"), "Marche active"),
      repeat(reps, [step("active", minutes(runMin), runTarget(c, "ef"), "Course très facile"), step("recovery", minutes(walkMin), runTarget(c, "walk"), "Marche")]),
      step("cooldown", minutes(5), runTarget(c, "walk"), "Marche pour finir"),
    ]),
    10 + reps * (runMin + walkMin),
    { why: WHY.runWalk, feel: FEEL.ef },
  );
}

export function easyRun(c: WeekContext, m: number, first = false): DraftSession {
  if (c.runWalk) return runWalk(c, m);
  const strides = first && c.level > 0 && (c.phase === "dev" || c.phase === "spe");
  const steps: Spec[] = [step("active", minutes(m), runTarget(c, "ef"), "Endurance fondamentale")];
  if (strides) steps.push(repeat(4, [step("active", seconds(15), runTarget(c, "a10"), "Ligne droite : accélération progressive"), step("recovery", seconds(45), runTarget(c, "rec"), "Marche ou trot")]));
  const tip = first && (c.phase === "base" || c.phase === "dev") ? "Si vous avez dix minutes de plus : du gainage (planche, chaise) après la séance." : undefined;
  return session("run", "Footing", "endurance", run(steps), m + (strides ? 4 : 0), { why: WHY.ef, feel: FEEL.ef, ...(tip ? { tip } : {}) });
}

function recoveryRun(c: WeekContext, m: number): DraftSession {
  return session("run", "Footing de récupération", "recovery", run([step("active", minutes(m), runTarget(c, "rec"), "Très lentement")]), m, {
    why: WHY.rec,
    feel: FEEL.rec,
    expectedRpe: RPE.rec,
  });
}

function fartlek(c: WeekContext, light = false): DraftSession {
  const beginner = c.level === 0;
  const reps = light ? 5 : clamp(Math.round((beginner ? 5 : 6) + (beginner ? 3 : 4) * c.progress), 5, 10);
  const off = beginner ? 1.5 : 1;
  const wu = beginner ? 10 : 15;
  const cd = beginner ? 5 : 10;
  return session(
    "run",
    "Fartlek",
    "tempo",
    run([warmup(c, wu), repeat(reps, [step("active", minutes(1), runTarget(c, "a10"), "Soutenu"), jog(c, off)]), cooldown(c, cd)]),
    wu + reps * (1 + off) + cd,
    { key: true, why: WHY.fartlek, feel: FEEL.a10, expectedRpe: RPE.tempo },
  );
}

function shortIntervals(c: WeekContext): DraftSession {
  const sets = c.level === 2 || c.progress > 0.5 ? 2 : 1;
  const per = c.level === 0 ? clamp(Math.round(6 + 2 * c.progress), 6, 8) : clamp(Math.round(8 + 4 * c.progress), 8, 12);
  const block = repeat(per, [step("active", seconds(30), runTarget(c, "vma"), "30 s vite"), step("recovery", seconds(30), runTarget(c, "rec"), "30 s de trot")]);
  const main: Spec[] = sets > 1 ? [repeat(sets, [block, jog(c, 3)])] : [block];
  return session("run", "VMA courte (30/30)", "vo2max", run([warmup(c, 20), ...main, cooldown(c, 10)]), 30 + sets * per + sets * 3, {
    key: true,
    why: WHY.vma,
    feel: FEEL.vma,
    expectedRpe: RPE.max,
  });
}

function longIntervals(c: WeekContext): DraftSession {
  const reps = clamp(Math.round(4 + 2 * c.progress) + (c.level === 2 ? 1 : 0), 4, 7);
  const d = c.level === 2 && c.progress > 0.5 ? 4 : 3;
  return session("run", "VMA longue", "vo2max", run([warmup(c, 20), repeat(reps, [step("active", minutes(d), runTarget(c, "vmal")), jog(c, 2)]), cooldown(c, 10)]), 30 + reps * (d + 2), {
    key: true,
    why: WHY.vmal,
    feel: FEEL.vma,
    expectedRpe: RPE.max,
  });
}

function threshold(c: WeekContext): DraftSession {
  const table: [number, number, number][][] = [
    [[3, 6, 2], [3, 8, 2], [2, 12, 3]],
    [[3, 8, 2], [3, 10, 2], [2, 15, 3]],
    [[3, 10, 2], [3, 12, 2], [2, 20, 3]],
  ];
  const [r, d, k] = table[c.level][Math.min(2, Math.floor(c.progress * 3))];
  return session("run", "Seuil", "threshold", run([warmup(c, 20), repeat(r, [step("active", minutes(d), runTarget(c, "seuil"), "Allure seuil"), jog(c, k)]), cooldown(c, 10)]), 30 + r * (d + k), {
    key: true,
    why: WHY.seuil,
    feel: FEEL.seuil,
    expectedRpe: RPE.hard,
  });
}

/** Allure de course (en km/h), pour convertir une distance en durée. */
function raceSpeed(c: WeekContext): number {
  const pct: Partial<Record<AutoGoal, number>> = { "5k": 1.065, "10k": 1.025, semi: 0.965, mara: 0.905, "tri-s": 1, "tri-m": 0.95, "tri-l": 0.88, "tri-xl": 0.81 };
  return c.runKmh * (pct[c.goal] ?? 0.9);
}

/** Répétitions à allure de course : en distance avec une allure seuil, sinon en durée équivalente. */
function racePaceReps(c: WeekContext, reps: number, km: number, recoveryMin: number, label: string): { specs: Spec[]; minutes: number } {
  const repMin = (km / raceSpeed(c)) * 60;
  const length = c.hasRunThreshold ? meters(km * 1000) : minutes(half(repMin));
  const name = c.hasRunThreshold ? label : `${label} (environ ${formatKm(km)})`;
  return { specs: [repeat(reps, [step("active", length, runTarget(c, "race"), name), jog(c, recoveryMin)])], minutes: reps * (repMin + recoveryMin) };
}

function racePace(c: WeekContext): DraftSession {
  const i = c.progress > 0.5 ? 1 : 0;
  let reps = 3;
  let km = 2;
  let k = 2;
  if (c.goal === "5k") {
    reps = [4, 6][i];
    km = 1;
  } else if (c.goal === "10k") {
    reps = c.level === 0 ? 3 : [3, 4][i];
    km = c.level === 0 ? 1.5 : 2;
  } else {
    const table: [number, number][][] =
      c.goal === "semi"
        ? [[[3, 2], [3, 3]], [[3, 3], [3, 4]], [[3, 4], [2, 6]]]
        : [[[2, 3], [2, 5]], [[2, 5], [3, 5]], [[3, 5], [2, 8]]];
    [reps, km] = table[c.level][i];
    k = 3;
  }
  const main = racePaceReps(c, reps, km, k, `Allure ${c.g.name}`);
  return session("run", "Allure spécifique", "race_pace", run([warmup(c, 20), ...main.specs, cooldown(c, 10)]), 30 + main.minutes, {
    key: true,
    why: WHY.racePace,
    feel: FEEL.racePace,
    expectedRpe: RPE.hard,
  });
}

function trailPace(c: WeekContext): DraftSession {
  const reps = clamp(Math.round(4 + 2 * c.progress), 4, 6);
  return session(
    "run",
    "Montées à l’effort de course",
    "race_pace",
    run([warmup(c, 20), repeat(reps, [step("active", minutes(5), runTarget(c, "seuil"), "En montée, à l’effort du jour J"), step("recovery", minutes(4), runTarget(c, "rec"), "Redescendre au trot")]), cooldown(c, 10)]),
    30 + reps * 9,
    { key: true, why: WHY.trailPace, feel: FEEL.seuil, expectedRpe: RPE.hard },
  );
}

function shortHills(c: WeekContext): DraftSession {
  const reps = c.level === 0 ? clamp(Math.round(5 + 3 * c.progress), 5, 8) : clamp(Math.round(6 + 4 * c.progress), 6, 10);
  return session(
    "run",
    "Côtes courtes",
    "vo2max",
    run([warmup(c, 20), repeat(reps, [step("active", seconds(45), runTarget(c, "vma"), "En côte (pente moyenne), effort fort"), step("recovery", seconds(60), runTarget(c, "rec"), "Redescendre en trottinant")]), cooldown(c, 10)]),
    30 + reps * 1.75,
    { key: true, why: WHY.hills, feel: FEEL.vma, expectedRpe: RPE.max },
  );
}

function longHills(c: WeekContext): DraftSession {
  const reps = clamp(Math.round(4 + 2 * c.progress), 4, 6);
  const d = c.level === 2 ? 3 : 2;
  return session(
    "run",
    "Côtes longues",
    "threshold",
    run([warmup(c, 20), repeat(reps, [step("active", minutes(d), runTarget(c, "seuil"), "En côte, effort soutenu"), step("recovery", minutes(d), runTarget(c, "rec"), "Redescendre en trottinant")]), cooldown(c, 10)]),
    30 + reps * d * 2,
    { key: true, why: WHY.hills, feel: FEEL.seuil, expectedRpe: RPE.hard },
  );
}

function reminder(c: WeekContext): DraftSession {
  if (c.g.kind !== "run") {
    return session(
      "run",
      "Rappel en côte",
      "race_pace",
      run([warmup(c, 20), repeat(4, [step("active", minutes(2), runTarget(c, "seuil"), "En montée, à l’effort de course"), step("recovery", minutes(2), runTarget(c, "rec"), "Redescendre au trot")]), cooldown(c, 10)]),
      46,
      { key: true, why: WHY.reminder, feel: FEEL.racePace, expectedRpe: RPE.hard },
    );
  }
  const [r, km, k] = ({ "5k": [6, 0.4, 1.5], "10k": [4, 1, 2], semi: [3, 2, 2], mara: [2, 3, 2] } as Record<string, [number, number, number]>)[c.goal];
  const main = racePaceReps(c, r, km, k, `Allure ${c.g.name}`);
  return session("run", "Rappel d’allure", "race_pace", run([warmup(c, 20), ...main.specs, cooldown(c, 10)]), 30 + main.minutes, {
    key: true,
    why: WHY.reminder,
    feel: FEEL.racePace,
    expectedRpe: RPE.hard,
  });
}

function vmaTest(c: WeekContext): DraftSession {
  return session(
    "run",
    "Test VMA (6 minutes)",
    "test",
    run([
      warmup(c, 20),
      repeat(3, [step("active", seconds(15), runTarget(c, "a10"), "Ligne droite"), step("recovery", seconds(45), runTarget(c, "rec"), "Trot")]),
      step("active", minutes(6), null, "Test : le plus loin possible en 6 minutes, à allure régulière", "Sur piste ou sur un parcours plat mesuré. Notez la distance parcourue."),
      cooldown(c, 10),
    ]),
    39,
    {
      key: true,
      test: "vma",
      expectedRpe: null,
      why: WHY.test,
      feel: FEEL.test,
      tip: "Notez la distance parcourue en 6 minutes, puis enregistrez-la dans « Plan automatique » : vos allures seront recalculées.",
    },
  );
}

function longRun(c: WeekContext, m: number): DraftSession {
  const g = c.g;
  if (c.runWalk) return runWalk(c, m, "Sortie longue en course-marche");
  if (g.kind === "trail") {
    let label = "Sur chemins, en endurance";
    if (g.elevation >= 200) {
      const kmh = c.runKmh * 0.64;
      const factor = c.phase === "base" ? 0.5 : c.phase === "dev" ? 0.7 : 0.9;
      const cap = Math.max(100, Math.min(2500, Math.round((g.elevation * 0.8) / 50) * 50));
      const dplus = clamp(Math.round(((m / 60) * kmh * (g.elevation / g.km) * factor) / 50) * 50, 100, cap);
      label = `Terrain vallonné, environ ${dplus} m de dénivelé positif, en endurance`;
    }
    return session(
      "run",
      "Sortie longue trail",
      "endurance",
      run([step("active", minutes(m), runTarget(c, "ef"), label, "Marchez d’un bon pas dans les montées raides, descendez en souplesse.")]),
      m,
      { why: WHY.longTrail, feel: FEEL.ef, expectedRpe: RPE.long },
    );
  }
  let steps: Spec[] = [step("active", minutes(m), runTarget(c, "ef"), "Endurance fondamentale")];
  if (c.phase === "spe" && !c.easier && (c.goal === "semi" || c.goal === "mara")) {
    const k = c.goal === "mara" && c.progress > 0.5 ? 3 : 2;
    const b = c.goal === "mara" ? (c.progress > 0.5 ? 20 : 15) : c.progress > 0.5 ? 15 : 10;
    const first = Math.round(m / 2);
    const last = Math.max(5, m - first - k * (b + 3));
    steps = [
      step("active", minutes(first), runTarget(c, "ef"), "Endurance fondamentale"),
      repeat(k, [step("active", minutes(b), runTarget(c, "race"), `Allure ${g.name}`), step("recovery", minutes(3), runTarget(c, "ef"), "Facile")]),
      step("active", minutes(last), runTarget(c, "ef"), "Endurance fondamentale"),
    ];
    return session("run", "Sortie longue", "endurance", run(steps), first + k * (b + 3) + last, { why: WHY.long, feel: FEEL.ef, expectedRpe: RPE.long });
  }
  if (c.phase === "spe" && c.level > 0 && m > 20) {
    steps = [step("active", minutes(m - 10), runTarget(c, "ef"), "Endurance fondamentale"), step("active", minutes(10), runTarget(c, "prog"), "Un peu plus vite, sans forcer")];
  }
  return session("run", "Sortie longue", "endurance", run(steps), m, { why: WHY.long, feel: FEEL.ef, expectedRpe: RPE.long });
}

export type RunRole = "Q1" | "Q2" | "EF" | "REC" | "SL";

function quality(role: "Q1" | "Q2", c: WeekContext): DraftSession {
  const trail = c.g.kind === "trail";
  if (c.runWalk) return runWalk(c, 30);
  if (c.test && role === "Q1") return vmaTest(c);
  if (c.easier) return role === "Q1" ? fartlek(c, true) : easyRun(c, 30);
  if (c.phase === "aff") return role === "Q1" ? reminder(c) : easyRun(c, 35, true);
  if (role === "Q1") {
    if (c.phase === "base") return trail ? shortHills(c) : c.level === 0 ? fartlek(c) : shortIntervals(c);
    if (c.phase === "dev") return trail ? longHills(c) : c.level === 0 ? threshold(c) : longIntervals(c);
    return trail ? (c.level === 0 ? trailPace(c) : longHills(c)) : c.level === 0 ? racePace(c) : c.g.km <= 10 ? longIntervals(c) : threshold(c);
  }
  if (c.phase === "base") return fartlek(c);
  if (c.phase === "dev") return threshold(c);
  return trail ? trailPace(c) : racePace(c);
}

export function runRoles(n: number, level: Level): RunRole[] {
  const roles: Record<number, RunRole[]> = {
    3: ["Q1", "EF", "SL"],
    4: ["Q1", "EF", "Q2", "SL"],
    5: ["Q1", "EF", "Q2", "REC", "SL"],
    6: ["Q1", "EF", "Q2", "EF", "REC", "SL"],
  };
  const list = roles[clamp(n, 3, 6)];
  return level === 0 ? list.map((r) => (r === "Q2" ? "EF" : r)) : list;
}

export function runWeek(c: WeekContext, roles: RunRole[]): DraftSession[] {
  const actual = c.recovery ? roles.map((r) => (r === "Q2" ? "EF" : r)) : roles;
  const n = actual.length;
  const load = c.load * c.factor;
  const boost = c.goal === "mara" || (c.g.kind === "trail" && c.g.km + c.g.elevation / 100 > 30) ? 0.1 : c.goal === "semi" ? 0.05 : 0;
  const longShare = ({ 3: 0.4, 4: 0.33, 5: 0.3, 6: 0.27 } as Record<number, number>)[n] ?? 0.3;
  const longCap = c.g.longRun[c.level] * (c.phase === "base" ? 0.85 : 1);
  const out: (DraftSession | undefined)[] = [];
  let used = 0;
  let easyWeight = 0;
  actual.forEach((r, i) => {
    if (r === "SL") out[i] = longRun(c, clamp(r5(load * (longShare + boost)), 30, Math.max(30, Math.round(longCap / 5) * 5)));
    else if (r === "Q1" || r === "Q2") out[i] = quality(r, c);
    else {
      easyWeight += r === "REC" ? 0.7 : 1;
      return;
    }
    used += out[i]!.minutes;
  });
  const rest = Math.max(0, load - used);
  let first = true;
  actual.forEach((r, i) => {
    if (out[i]) return;
    const m = r === "REC" ? clamp(r5((rest / (easyWeight || 1)) * 0.7), 20, 40) : clamp(r5(rest / (easyWeight || 1)), 25, c.level === 2 ? 80 : 70);
    out[i] = r === "REC" ? (c.runWalk ? runWalk(c, m) : recoveryRun(c, m)) : easyRun(c, m, first);
    if (r === "EF") first = false;
  });
  return out as DraftSession[];
}

// ---------------------------------------------------------------------------
// Triathlon
// ---------------------------------------------------------------------------

export type TriRole = "SW1" | "SW2" | "SW3" | "B1" | "BE" | "BL" | "R1" | "RE" | "RL";

export const TRI_ROLES: Record<number, TriRole[]> = {
  4: ["SW1", "B1", "R1", "BL"],
  5: ["SW1", "B1", "R1", "BL", "RL"],
  6: ["SW1", "B1", "R1", "SW2", "BL", "RL"],
  7: ["SW1", "B1", "R1", "SW2", "RE", "BL", "RL"],
  8: ["SW1", "B1", "R1", "SW2", "BE", "RE", "BL", "RL"],
  9: ["SW1", "B1", "R1", "SW2", "BE", "RE", "SW3", "BL", "RL"],
  10: ["SW1", "B1", "R1", "SW2", "BE", "RE", "SW3", "RE", "BL", "RL"],
};

const swimSegment = (steps: Spec[]): SegmentSpec[] => [{ sport: "swim", steps }];
const swimRest = (s: number) => step("rest", seconds(s), null, "Récupération");

function swim(role: TriRole, c: WeekContext, m: number): DraftSession {
  const total = Math.max(800, Math.round((m * 60) / (c.css + 15)) * 100);
  const wu = total >= 1800 ? 300 : 200;
  const cd = 200;
  const easy = (distance: number, label = "Facile") => step("warmup", meters(distance), swimTarget(c, "en"), label);
  const calm = step("cooldown", meters(cd), swimTarget(c, "easy"), "Très facile");
  if (c.testCss && role === "SW1") {
    return session(
      "swim",
      "Test natation (400 m + 200 m)",
      "test",
      swimSegment([
        easy(300),
        repeat(4, [step("active", meters(50), swimTarget(c, "tech"), "Progressif"), swimRest(20)]),
        step("active", meters(400), null, "400 m le plus vite possible, régulier : notez votre temps"),
        step("rest", minutes(5), null, "Récupération : nage très lente ou repos"),
        step("active", meters(200), null, "200 m le plus vite possible : notez votre temps"),
        calm,
      ]),
      40,
      {
        key: true,
        test: "css",
        expectedRpe: null,
        why: WHY.testCss,
        feel: FEEL.test,
        tip: "Notez vos deux temps, puis enregistrez-les dans « Plan automatique » : votre CSS sera calculée.",
      },
    );
  }
  if (role === "SW1" && c.phase === "aff") {
    return session(
      "swim",
      "Natation : rappel",
      "race_pace",
      swimSegment([
        easy(300),
        repeat(6, [step("active", meters(100), swimTarget(c, "race"), "Allure course"), swimRest(20)]),
        repeat(4, [step("active", meters(50), swimTarget(c, "fast"), "Vite"), swimRest(30)]),
        calm,
      ]),
      m,
      { key: true, why: WHY.reminder, feel: FEEL.seuil, expectedRpe: RPE.hard },
    );
  }
  if (role === "SW1" && c.phase === "dev" && !c.easier) {
    const k = Math.max(6, Math.round((total - wu - 200 - cd) / 100));
    return session(
      "swim",
      "Natation : vitesse critique",
      "threshold",
      swimSegment([
        easy(wu),
        repeat(4, [step("drill", meters(50), null, "Éducatif"), swimRest(20)]),
        repeat(k, [step("active", meters(100), swimTarget(c, "css"), "Vitesse critique"), swimRest(15)]),
        calm,
      ]),
      m,
      { key: true, why: WHY.swimCss, feel: FEEL.seuil, expectedRpe: RPE.hard },
    );
  }
  if (role === "SW1" && c.phase === "spe" && !c.easier) {
    const k = Math.max(2, Math.floor((total - wu - cd) / 400));
    const rest = Math.round((total - wu - cd - k * 400) / 100);
    const steps: Spec[] = [easy(wu), repeat(k, [step("active", meters(400), swimTarget(c, "race"), "Allure course"), swimRest(30)])];
    if (rest > 0) steps.push(step("active", meters(rest * 100), swimTarget(c, "en"), "Souple"));
    steps.push(calm);
    return session("swim", "Natation : allure course", "race_pace", swimSegment(steps), m, {
      key: true,
      why: WHY.swimRace,
      feel: FEEL.seuil,
      expectedRpe: RPE.hard,
    });
  }
  if (role === "SW2") {
    const k = Math.max(2, Math.floor((total - 200 - cd) / 400));
    return session(
      "swim",
      "Natation : endurance",
      "endurance",
      swimSegment([easy(200), repeat(k, [step("active", meters(400), swimTarget(c, "en"), "Endurance"), swimRest(30)]), calm]),
      m,
      { why: WHY.swimEn, feel: FEEL.ef, ...(c.phase === "spe" ? { tip: "Si vous le pouvez, nagez en eau libre avec votre combinaison." } : {}) },
    );
  }
  const k = Math.max(4, Math.round((total - wu - 300 - cd) / 100));
  return session(
    "swim",
    "Natation : technique",
    "technique",
    swimSegment([
      easy(wu),
      repeat(6, [step("drill", meters(50), null, "Éducatifs : rattrapé, poings fermés, battements"), swimRest(20)]),
      repeat(k, [step("active", meters(100), swimTarget(c, "tech"), "En soignant la nage"), swimRest(20)]),
      calm,
    ]),
    m,
    { key: role === "SW1", why: WHY.swimTech, feel: FEEL.ef, expectedRpe: role === "SW1" ? RPE.tempo : RPE.easy },
  );
}

const bike = (steps: Spec[]): SegmentSpec[] => [{ sport: "bike", steps }];

function bikeEndurance(c: WeekContext, m: number): DraftSession {
  return session("bike", "Vélo : endurance", "endurance", bike([step("active", minutes(m), bikeTargets(c, "z2"), "Endurance, pédalage souple")]), m, { why: WHY.bikeEn, feel: FEEL.ef });
}

function bikeQuality(c: WeekContext, m: number): DraftSession {
  const goal = c.goal as TriGoal;
  const warm = (n: number, label = "Facile") => step("warmup", minutes(n), bikeTargets(c, "z2"), label);
  const easyOut = step("cooldown", minutes(10), bikeTargets(c, "z1"), "Souple");
  if (c.easier) return bikeEndurance(c, r5(m * 0.8));
  if (c.phase === "base") {
    if (c.level > 0 && c.progress > 0.5) {
      return session("bike", "Vélo : tempo", "tempo", bike([warm(15), repeat(3, [step("active", minutes(8), bikeTargets(c, "tempo"), "Tempo"), step("recovery", minutes(4), bikeTargets(c, "z1"), "Souple")]), easyOut]), 61, {
        key: true,
        why: WHY.bikeTempo,
        feel: FEEL.tempo,
        expectedRpe: RPE.tempo,
      });
    }
    const k = clamp(Math.round(6 + 4 * c.progress), 6, 10);
    const e = Math.max(10, m - 25 - k * 3);
    return session(
      "bike",
      "Vélo : vélocité",
      "endurance",
      bike([
        warm(15),
        repeat(k, [step("active", minutes(1), bikeTargets(c, "cadence"), "Vélocité : 100 à 110 tours par minute"), step("recovery", minutes(2), bikeTargets(c, "z1"), "Souple")]),
        step("active", minutes(e), bikeTargets(c, "z2"), "Endurance"),
        easyOut,
      ]),
      25 + k * 3 + e,
      { key: true, why: WHY.bikeCadence, feel: FEEL.ef, expectedRpe: RPE.easy },
    );
  }
  if (c.phase === "dev") {
    const table: [number, number, number][] = c.level === 0 ? [[3, 8, 4], [3, 10, 5], [2, 15, 5]] : [[3, 10, 5], [3, 12, 5], [2, 20, 5]];
    const [r, d, k] = table[Math.min(2, Math.floor(c.progress * 3))];
    return session(
      "bike",
      "Vélo : sweet spot",
      "tempo",
      bike([warm(15, "Progressif"), repeat(r, [step("active", minutes(d), bikeTargets(c, "ss"), "Sweet spot : soutenu mais tenable"), step("recovery", minutes(k), bikeTargets(c, "z1"), "Souple")]), easyOut]),
      25 + r * (d + k),
      { key: true, why: WHY.bikeSs, feel: FEEL.seuil, expectedRpe: RPE.hard },
    );
  }
  if (c.phase === "spe") {
    const table: Record<TriGoal, [number, number, number][]> = {
      "tri-s": [[4, 6, 3], [5, 6, 3]],
      "tri-m": [[3, 10, 4], [3, 12, 4]],
      "tri-l": [[3, 15, 5], [2, 25, 5]],
      "tri-xl": [[2, 30, 5], [2, 40, 5]],
    };
    const [r, d, k] = table[goal][c.progress > 0.5 ? 1 : 0];
    return session(
      "bike",
      "Vélo : allure course",
      "race_pace",
      bike([warm(15, "Progressif"), repeat(r, [step("active", minutes(d), bikeTargets(c, "race"), "Allure course"), step("recovery", minutes(k), bikeTargets(c, "z1"), "Souple")]), easyOut]),
      25 + r * (d + k),
      { key: true, why: WHY.bikeRace, feel: FEEL.racePace, expectedRpe: RPE.hard },
    );
  }
  return session(
    "bike",
    "Vélo : rappel d’allure",
    "race_pace",
    bike([warm(20), repeat(3, [step("active", minutes(5), bikeTargets(c, "race"), "Allure course"), step("recovery", minutes(3), bikeTargets(c, "z1"), "Souple")]), easyOut]),
    54,
    { key: true, why: WHY.reminder, feel: FEEL.racePace, expectedRpe: RPE.hard },
  );
}

function bikeLong(c: WeekContext, m: number, brickMin: number): DraftSession {
  const goal = c.goal as TriGoal;
  let bikeSteps: Spec[] = [step("active", minutes(m), bikeTargets(c, "z2"), "Endurance")];
  if (c.phase === "spe" && !c.easier) {
    const long = goal === "tri-l" || goal === "tri-xl";
    const k = long && c.progress <= 0.5 ? 2 : 3;
    const b = goal === "tri-xl" ? (c.progress > 0.5 ? 30 : 20) : goal === "tri-l" ? (c.progress > 0.5 ? 25 : 15) : 10;
    const first = Math.round(m * 0.4);
    const last = Math.max(10, m - first - k * (b + 5));
    bikeSteps = [
      step("active", minutes(first), bikeTargets(c, "z2"), "Endurance"),
      repeat(k, [step("active", minutes(b), bikeTargets(c, "race"), "Allure course"), step("recovery", minutes(5), bikeTargets(c, "z2"), "Endurance")]),
      step("active", minutes(last), bikeTargets(c, "z2"), "Endurance"),
    ];
    m = first + k * (b + 5) + last;
  }
  if (!brickMin) {
    return session("bike", "Sortie longue vélo", "endurance", bike(bikeSteps), m, { why: WHY.bikeLong, feel: FEEL.ef, expectedRpe: RPE.long });
  }
  const racePaced = c.phase === "spe";
  return session(
    "brick",
    "Sortie longue vélo + course",
    "endurance",
    [
      { sport: "bike", steps: bikeSteps },
      {
        sport: "run",
        steps: [
          step("transition", minutes(2), null, "Transition : posez le vélo"),
          step("active", minutes(brickMin), runTarget(c, racePaced ? "race" : "ef"), racePaced ? "Course à votre allure de triathlon" : "Course facile"),
        ],
      },
    ],
    m + 2 + brickMin,
    { why: WHY.brick, feel: FEEL.ef, expectedRpe: RPE.long },
  );
}

function triRunQuality(c: WeekContext, m: number): DraftSession {
  if (c.easier || c.recovery) return easyRun(c, r5(m * 0.8));
  if (c.phase === "base") return fartlek(c);
  if (c.phase === "dev") return threshold(c);
  if (c.phase === "aff") {
    const main = racePaceReps(c, 3, 1, 2, "Allure de course");
    return session("run", "Course : rappel d’allure", "race_pace", run([warmup(c, 15), ...main.specs, cooldown(c, 10)]), 25 + main.minutes, {
      key: true,
      why: WHY.reminder,
      feel: FEEL.racePace,
      expectedRpe: RPE.hard,
    });
  }
  const [r, km] = ({ "tri-s": [4, 1], "tri-m": [3, 2], "tri-l": [3, 3], "tri-xl": [2, 4] } as Record<TriGoal, [number, number]>)[c.goal as TriGoal];
  const main = racePaceReps(c, r, km, 2, "Allure de course en triathlon");
  return session("run", "Course : allure triathlon", "race_pace", run([warmup(c, 15), ...main.specs, cooldown(c, 10)]), 25 + main.minutes, {
    key: true,
    why: WHY.triRun,
    feel: FEEL.racePace,
    expectedRpe: RPE.hard,
  });
}

export function triWeek(c: WeekContext, roles: TriRole[]): DraftSession[] {
  const g = c.g;
  const load = c.load * c.factor;
  const [fs, fb, fr] = g.share;
  const brickMin = c.easier ? 0 : c.phase === "dev" ? g.brick[0] : c.phase === "spe" ? g.brick[c.level] : 0;
  const count = (prefix: string) => roles.filter((r) => r.startsWith(prefix)).length;
  const nSwim = count("SW");
  const nBike = count("B");
  const nRun = count("R");
  const swimTime = load * fs;
  const bikeTime = load * fb;
  const runTime = Math.max(30, load * fr - brickMin);
  const swimMin = clamp(r5(swimTime / nSwim), 25, 75);
  const longBike = clamp(r5(bikeTime * (nBike === 2 ? 0.6 : 0.5)), 45, Math.round((g.longBike[c.level] * (c.phase === "base" ? 0.8 : 1)) / 5) * 5);
  const bikeQ = clamp(r5(bikeTime * (nBike === 2 ? 0.4 : 0.3)), 45, 90);
  const bikeE = clamp(r5((bikeTime - longBike - bikeQ) / Math.max(1, nBike - 2)), 30, 90);
  const hasLongRun = roles.includes("RL");
  const longRunMin = hasLongRun ? clamp(r5(runTime * (nRun >= 3 ? 0.45 : 0.55)), 30, Math.round((g.longRunTri[c.level] * (c.phase === "base" ? 0.8 : 1)) / 5) * 5) : 0;
  const runQ = clamp(r5(hasLongRun ? runTime * 0.3 : runTime * 0.6), 30, 60);
  const nEasy = roles.filter((r) => r === "RE").length;
  const runE = clamp(r5((runTime - longRunMin - runQ) / Math.max(1, nEasy)), 20, 50);
  let first = true;
  return roles.map((r) => {
    if (r.startsWith("SW")) return swim(r, c, swimMin);
    if (r === "B1") return bikeQuality(c, bikeQ);
    if (r === "BE") return bikeEndurance(c, bikeE);
    if (r === "BL") return bikeLong(c, longBike, brickMin);
    if (r === "R1") return triRunQuality(c, runQ);
    if (r === "RL") {
      return session("run", "Sortie longue course", "endurance", run([step("active", minutes(longRunMin), runTarget(c, "ef"), "Endurance fondamentale")]), longRunMin, {
        why: WHY.long,
        feel: FEEL.ef,
        expectedRpe: RPE.long,
      });
    }
    const s = easyRun(c, runE, first);
    first = false;
    return s;
  });
}

// ---------------------------------------------------------------------------
// Semaine de course
// ---------------------------------------------------------------------------

const TRI_DISTANCES: Record<TriGoal, { swim: number; bike: number; run: number; transition: number }> = {
  "tri-s": { swim: 750, bike: 20, run: 5, transition: 3 },
  "tri-m": { swim: 1500, bike: 40, run: 10, transition: 3 },
  "tri-l": { swim: 1900, bike: 90, run: 21.1, transition: 5 },
  "tri-xl": { swim: 3800, bike: 180, run: 42.2, transition: 5 },
};

export function raceDay(c: WeekContext, label: string): DraftSession {
  const g = c.g;
  const extra = { race: true, key: false, expectedRpe: null, why: "C’est le jour de votre course. Profitez : le travail est fait." } as const;
  if (g.kind === "tri") {
    const d = TRI_DISTANCES[c.goal as TriGoal];
    return session(
      "brick",
      `Jour J : ${label}`,
      "race",
      [
        { sport: "swim", steps: [step("active", meters(d.swim), swimTarget(c, "race"), "Natation : partez calme, trouvez votre rythme avant d’accélérer")] },
        {
          sport: "bike",
          steps: [step("transition", minutes(d.transition), null, "Transition 1"), step("active", meters(d.bike * 1000), bikeTargets(c, "race"), "Vélo : effort régulier, buvez et mangez régulièrement")],
        },
        {
          sport: "run",
          steps: [step("transition", minutes(d.transition), null, "Transition 2"), step("active", meters(d.run * 1000), runTarget(c, "race"), "Course : deux premiers kilomètres tranquilles")],
        },
      ],
      0,
      { ...extra, feel: "Ne testez rien de nouveau le jour J." },
    );
  }
  if (g.kind === "trail") {
    return session(
      "run",
      `Jour J : ${label}`,
      "race",
      run([
        step(
          "active",
          meters(g.km * 1000),
          runTarget(c, "race"),
          g.elevation ? `Trail : ${formatKm(g.km)}, ${Math.round(g.elevation)} m de dénivelé positif` : `Trail : ${formatKm(g.km)}`,
          "Partez à l’effort, pas au chrono : marchez dans les montées raides dès le début. Buvez et mangez régulièrement, avec ce que vous avez testé à l’entraînement.",
        ),
      ]),
      0,
      { ...extra, feel: "Gardez de la fraîcheur pour les descentes de la fin." },
    );
  }
  const notes = ["Partez prudemment : le premier kilomètre un peu plus lent que prévu."];
  if (g.km > 15) notes.push("Buvez un peu à chaque ravitaillement, et ne testez rien de nouveau le jour J.");
  notes.push("Si vous vous sentez bien dans le dernier quart, accélérez.");
  return session("run", `Jour J : ${label}`, "race", run([step("active", meters(g.km * 1000), runTarget(c, "race"), `Course : ${label}`, notes.join(" "))]), 0, {
    ...extra,
    feel: FEEL.racePace,
  });
}

/** Séances de la semaine de course, par écart au jour J et par priorité (les plus utiles d’abord). */
export function raceWeekSessions(c: WeekContext): { offset: number; priority: number; build: () => DraftSession | null }[] {
  if (c.g.kind === "tri") {
    return [
      {
        offset: -2,
        priority: 1,
        build: () =>
          session(
            "brick",
            "Enchaînement court",
            "race_pace",
            [
              { sport: "bike", steps: [step("active", minutes(10), bikeTargets(c, "z2"), "Facile"), repeat(3, [step("active", minutes(1), bikeTargets(c, "race"), "Allure course"), step("recovery", minutes(2), bikeTargets(c, "z1"), "Souple")])] },
              { sport: "run", steps: [step("transition", minutes(1), null, "Transition"), step("active", minutes(10), runTarget(c, "ef"), "Course facile avec trois accélérations")] },
            ],
            30,
            { why: WHY.activation, feel: FEEL.ef },
          ),
      },
      {
        offset: -5,
        priority: 2,
        build: () =>
          session(
            "bike",
            "Vélo : rappel",
            "race_pace",
            bike([step("warmup", minutes(15), bikeTargets(c, "z2"), "Facile"), repeat(3, [step("active", minutes(3), bikeTargets(c, "race"), "Allure course"), step("recovery", minutes(3), bikeTargets(c, "z1"), "Souple")]), step("cooldown", minutes(12), bikeTargets(c, "z2"), "Facile")]),
            45,
            { why: WHY.reminder, feel: FEEL.ef },
          ),
      },
      {
        offset: -3,
        priority: 3,
        build: () =>
          session(
            "swim",
            "Natation facile",
            "endurance",
            swimSegment([step("active", minutes(15), swimTarget(c, "en"), "Nage facile"), repeat(4, [step("active", meters(50), swimTarget(c, "tech"), "Un peu plus vite"), swimRest(20)]), step("cooldown", minutes(5), swimTarget(c, "easy"), "Très facile")]),
            25,
            { why: WHY.activation, feel: FEEL.ef },
          ),
      },
      {
        offset: -4,
        priority: 4,
        build: () =>
          session(
            "run",
            "Footing",
            "endurance",
            run([step("active", minutes(30), runTarget(c, "ef"), "Facile"), repeat(4, [step("active", seconds(15), runTarget(c, "a10"), "Ligne droite"), step("recovery", seconds(45), runTarget(c, "rec"), "Trot")])]),
            34,
            { why: WHY.activation, feel: FEEL.ef },
          ),
      },
      {
        offset: -6,
        priority: 5,
        build: () =>
          session("swim", "Natation : technique", "technique", swimSegment([step("active", minutes(30), swimTarget(c, "en"), "Nage facile avec quelques éducatifs")]), 30, { why: WHY.swimTech, feel: FEEL.ef }),
      },
    ];
  }
  return [
    {
      offset: -2,
      priority: 1,
      build: () =>
        session(
          "run",
          "Footing d’activation",
          "endurance",
          run([step("active", minutes(20), runTarget(c, "ef"), "Facile"), repeat(4, [step("active", seconds(20), runTarget(c, "a10"), "Accélération"), jog(c, 1)])]),
          26,
          { why: WHY.activation, feel: FEEL.ef },
        ),
    },
    { offset: -5, priority: 2, build: () => (c.level > 0 && c.g.kind === "run" ? reminder(c) : easyRun(c, 30)) },
    { offset: -4, priority: 3, build: () => easyRun(c, 30) },
    { offset: -6, priority: 4, build: () => easyRun(c, 35) },
    {
      offset: -1,
      priority: 5,
      build: () =>
        c.level === 2
          ? session(
              "run",
              "Veille de course",
              "endurance",
              run([step("active", minutes(15), runTarget(c, "ef"), "Très facile"), repeat(3, [step("active", seconds(15), runTarget(c, "a10"), "Ligne droite"), step("recovery", seconds(45), runTarget(c, "rec"), "Trot")])]),
              18,
              { why: WHY.eve, feel: FEEL.ef },
            )
          : null,
    },
  ];
}

/** Séance allégée : après une blessure, une maladie ou une séance jugée trop dure. */
export function lighten(s: DraftSession, c: WeekContext, why: "pain" | "hard"): DraftSession {
  const m = r5(Math.max(20, s.minutes * 0.7));
  const reason =
    why === "pain"
      ? "Séance allégée : une blessure ou une maladie est notée dans votre calendrier. Si la douleur persiste, demandez l’avis d’un professionnel de santé."
      : "Séance allégée : une séance précédente a été jugée trop dure. On récupère avant de repartir.";
  let light: DraftSession;
  if (s.sport === "swim") {
    light = session("swim", "Natation facile", "recovery", swimSegment([step("active", minutes(m), swimTarget(c, "easy"), "Nage facile et souple")]), m, { expectedRpe: RPE.rec });
  } else if (s.sport === "bike" || s.sport === "brick") {
    light = { ...bikeEndurance(c, m), objective: "recovery", expectedRpe: RPE.rec };
  } else if (why === "pain") {
    const n = Math.min(m, 30);
    light = session("run", "Repos ou footing très léger", "recovery", run([step("active", minutes(n), runTarget(c, "rec"), "Repos. Si vous n’avez plus mal : très facile")]), n, { expectedRpe: RPE.rec });
  } else {
    light = recoveryRun(c, Math.min(m, 40));
  }
  return { ...light, key: false, light: why, why: reason, feel: FEEL.rec };
}

export function sessionWorkout(s: DraftSession) {
  return buildWorkout(s.segments);
}
