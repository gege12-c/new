/**
 * Briques des séances automatiques : cibles par zone et construction du déroulé au format interne.
 *
 * Les cibles sont relatives (% de la vitesse au seuil en course et en natation, % de FTP à vélo),
 * comme celles des séances types : l’affichage, les totaux et les exports les résolvent avec les
 * seuils de l’athlète en vigueur à la date de la séance. Sans allure seuil (ou sans CSS), la cible
 * devient l’effort ressenti (RPE) : rien n’est inventé.
 *
 * Les identifiants des blocs sont numérotés dans l’ordre (g1, s2, r3…) : une même séance produit
 * toujours le même document, ce qui permet de savoir si elle a changé.
 */
import type { Length, SegmentSport, StepType, Target, Workout, WorkoutNode } from "@/lib/workout/schema";
import type { AutoGoal, TriGoal } from "./goals";

export type Band = readonly [number, number];

/** Zones de course à pied, en % de la vitesse au seuil (allure seuil ≈ 86 % de la VMA). */
export type RunZone = "walk" | "rec" | "ef" | "prog" | "a10" | "seuil" | "vmal" | "vma" | "race";
export type BikeZone = "z1" | "z2" | "tempo" | "ss" | "race" | "cadence";
export type SwimZone = "easy" | "en" | "tech" | "css" | "race" | "fast";

const RUN_PCT: Record<Exclude<RunZone, "walk" | "race">, Band> = {
  rec: [67, 74],
  ef: [76, 84],
  prog: [85, 92],
  a10: [102, 106],
  seuil: [97, 102],
  vmal: [107, 110],
  vma: [113, 119],
};
const RUN_RPE: Record<Exclude<RunZone, "race">, Band> = {
  walk: [1, 2],
  rec: [2, 3],
  ef: [3, 4],
  prog: [5, 6],
  a10: [6, 7],
  seuil: [7, 8],
  vmal: [8, 9],
  vma: [8, 9],
};
/** Allure de course, en % de la vitesse au seuil, par objectif (triathlon : course à pied après le vélo). */
const RACE_RUN_PCT: Record<Exclude<AutoGoal, "trail">, Band> = {
  "5k": [105, 108],
  "10k": [101, 104],
  semi: [95, 98],
  mara: [89, 92],
  "tri-s": [98, 102],
  "tri-m": [93, 97],
  "tri-l": [86, 90],
  "tri-xl": [79, 83],
};
const RACE_RUN_RPE: Record<AutoGoal, Band> = {
  "5k": [8, 9],
  "10k": [7, 8],
  semi: [6, 7],
  mara: [5, 6],
  trail: [5, 6],
  "tri-s": [7, 8],
  "tri-m": [6, 7],
  "tri-l": [5, 6],
  "tri-xl": [4, 5],
};

/** Vélo, % de FTP (Coggan). */
const BIKE_PCT: Record<Exclude<BikeZone, "race" | "cadence">, Band> = { z1: [45, 55], z2: [56, 75], tempo: [76, 87], ss: [88, 94] };
export const BIKE_RACE_PCT: Record<TriGoal, Band> = { "tri-s": [92, 100], "tri-m": [86, 93], "tri-l": [76, 83], "tri-xl": [66, 74] };

/** Natation, % de la vitesse critique (CSS). */
const SWIM_PCT: Record<Exclude<SwimZone, "race">, Band> = { easy: [80, 86], en: [87, 93], tech: [93, 96], css: [98, 101], fast: [104, 110] };
const SWIM_RACE_PCT: Record<TriGoal, Band> = { "tri-s": [95, 98], "tri-m": [95, 98], "tri-l": [93, 96], "tri-xl": [91, 94] };
const SWIM_RPE: Record<SwimZone, Band> = { easy: [2, 3], en: [3, 4], tech: [4, 5], css: [7, 8], race: [6, 7], fast: [8, 9] };

const target = (metric: Target["metric"], unit: Target["unit"], [min, max]: Band): Target => ({ metric, unit, min, max });
const rpe = (band: Band): Target => target("rpe", "scale", band);

export interface TargetContext {
  goal: AutoGoal;
  /** L’athlète a une allure seuil en course à pied : cibles en % du seuil, sinon en RPE. */
  hasRunThreshold: boolean;
  /** L’athlète a une CSS : cibles de natation en % de la CSS, sinon en RPE. */
  hasCss: boolean;
}

export function runTarget(c: TargetContext, zone: RunZone): Target {
  if (zone === "walk") return rpe(RUN_RPE.walk);
  if (zone === "race") {
    if (c.goal === "trail" || !c.hasRunThreshold) return rpe(RACE_RUN_RPE[c.goal]);
    return target("pace", "percent_threshold", RACE_RUN_PCT[c.goal]);
  }
  return c.hasRunThreshold ? target("pace", "percent_threshold", RUN_PCT[zone]) : rpe(RUN_RPE[zone]);
}

export function bikeTargets(c: TargetContext, zone: BikeZone): Target[] {
  if (zone === "cadence") return [target("power", "percent_ftp", BIKE_PCT.z2), target("cadence", "rpm", [100, 110])];
  const band = zone === "race" ? BIKE_RACE_PCT[c.goal as TriGoal] ?? BIKE_PCT.tempo : BIKE_PCT[zone];
  return [target("power", "percent_ftp", band)];
}

export function swimTarget(c: TargetContext, zone: SwimZone): Target {
  if (!c.hasCss) return rpe(SWIM_RPE[zone]);
  const band = zone === "race" ? SWIM_RACE_PCT[c.goal as TriGoal] ?? SWIM_PCT.tech : SWIM_PCT[zone];
  return target("pace", "percent_threshold", band);
}

// ---------------------------------------------------------------------------
// Déroulé
// ---------------------------------------------------------------------------

export interface StepSpec {
  type: StepType;
  length: Length;
  targets: Target[];
  label?: string;
  notes?: string;
}
export interface RepeatSpec {
  repeat: number;
  steps: Spec[];
}
export type Spec = StepSpec | RepeatSpec;
export interface SegmentSpec {
  sport: SegmentSport;
  steps: Spec[];
}

export const minutes = (n: number): Length => ({ unit: "time", seconds: Math.max(1, Math.round(n * 60)) });
export const seconds = (n: number): Length => ({ unit: "time", seconds: Math.max(1, Math.round(n)) });
export const meters = (n: number): Length => ({ unit: "distance", meters: Math.max(1, Math.round(n)) });

export function step(type: StepType, length: Length, targets: Target | Target[] | null, label?: string, notes?: string): StepSpec {
  const list = targets === null ? [] : Array.isArray(targets) ? targets : [targets];
  return { type, length, targets: list, ...(label ? { label } : {}), ...(notes ? { notes } : {}) };
}

export const repeat = (count: number, steps: Spec[]): RepeatSpec => ({ repeat: Math.max(1, Math.round(count)), steps });

/** Construit le document de séance, avec des identifiants numérotés dans l’ordre. */
export function buildWorkout(segments: SegmentSpec[]): Workout {
  let counter = 0;
  const id = (prefix: string) => `${prefix}${++counter}`;
  const node = (spec: Spec): WorkoutNode => {
    if ("repeat" in spec) {
      const repeatId = id("r");
      return { kind: "repeat", id: repeatId, count: spec.repeat, steps: spec.steps.map(node) };
    }
    const stepId = id("s");
    return {
      kind: "step",
      id: stepId,
      type: spec.type,
      length: spec.length,
      targets: spec.targets,
      ...(spec.label ? { label: spec.label } : {}),
      ...(spec.notes ? { notes: spec.notes } : {}),
    };
  };
  return {
    schemaVersion: 1,
    segments: segments.map((segment) => {
      const segmentId = id("g");
      return { id: segmentId, sport: segment.sport, steps: segment.steps.map(node) };
    }),
  };
}
