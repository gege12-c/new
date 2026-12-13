/**
 * Séances du plan prêtes à écrire : déroulé validé par le schéma, totaux calculés avec les seuils
 * de l’athlète (seuls les totaux exacts ou estimés sont gardés : une somme partielle mentirait).
 */
import { computeTotals } from "@/lib/workout/compute";
import { parseWorkout } from "@/lib/workout/schema";
import type { AthleteThresholds } from "@/lib/workout/zones";
import type { AutoSession } from "./engine";
import { isTriGoal, type AutoPlanParams } from "./goals";

/** Élément attendu par les fonctions create_auto_plan et sync_auto_plan. */
export interface AutoSessionItem {
  slot: string;
  date: string;
  sport: string;
  title: string;
  objective: string;
  description: string;
  content: unknown;
  planned_duration_s: number | null;
  planned_distance_m: number | null;
  minutes: number;
  expected_rpe: number | null;
}

export class InvalidAutoSession extends Error {}

export function toItems(sessions: AutoSession[], thresholds: AthleteThresholds): AutoSessionItem[] {
  return sessions.map((s) => {
    const parsed = parseWorkout(s.content);
    if (!parsed.success) throw new InvalidAutoSession(`${s.slot} : ${parsed.errors[0]?.message ?? "déroulé invalide"}`);
    const totals = computeTotals(parsed.data, thresholds);
    const keep = (status: string) => status === "exact" || status === "estimated";
    return {
      slot: s.slot,
      date: s.date,
      sport: s.sport,
      title: s.title,
      objective: s.objective,
      description: s.description,
      content: parsed.data,
      planned_duration_s: keep(totals.duration.status) && totals.duration.value > 0 ? Math.round(totals.duration.value) : null,
      planned_distance_m: keep(totals.distance.status) && totals.distance.value > 0 ? Math.round(totals.distance.value * 10) / 10 : null,
      minutes: s.minutes,
      expected_rpe: s.expectedRpe,
    };
  });
}

/** Compétition créée avec le plan (quand aucune n’existe ce jour-là). */
export function planEvent(params: AutoPlanParams, name: string) {
  const distance: Record<AutoPlanParams["goal"], string> = {
    "5k": "5 km",
    "10k": "10 km",
    semi: "Semi-marathon",
    mara: "Marathon",
    trail: params.trailKm ? `${Math.round(params.trailKm)} km${params.trailElevation ? `, ${Math.round(params.trailElevation)} m D+` : ""}` : "Trail",
    "tri-s": "Distance S",
    "tri-m": "Distance M",
    "tri-l": "Distance L (70.3)",
    "tri-xl": "Ironman",
  };
  return { name, sport: isTriGoal(params.goal) ? "triathlon" : "run", distance: distance[params.goal] };
}
