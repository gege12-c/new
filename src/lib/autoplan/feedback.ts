/**
 * Retours de l’athlète pour le moteur des plans automatiques, à partir de ce que TriCoach sait de
 * chaque séance du plan : déclaration (faite, partielle, non faite, effort ressenti), activités
 * rattachées venues d’une autre source que Strava, notes du calendrier (indisponible, malade,
 * blessé). Les activités Strava n’y entrent jamais : l’accord API Strava interdit d’en tirer des
 * analyses, même dérivées (§5.4).
 */
import { activityDuration } from "@/lib/activities/compare";
import type { RealizedRange } from "@/lib/activities/realization";
import { isAttached } from "@/lib/activities/realization";
import type { AthleteThresholds } from "@/lib/workout/zones";
import { ENGINE_VERSION, type CalendarFlag, type PlanFeedback, type SlotFeedback } from "./engine";
import type { AutoPlanParams } from "./goals";

/** Place d’une séance dans le plan, telle que la base la garde. */
export interface PlanSlot {
  slot: string;
  session_id: string | null;
  scheduled_date: string;
  planned_minutes: number | null;
  expected_rpe: number | null;
}

export interface NoteRow {
  kind: string;
  start_date: string;
  end_date: string;
}

const DONE_RATIO = 0.8;

/** Retours des séances passées (jusqu’à `today` compris) et notes du calendrier utiles au plan. */
export function planFeedback(slots: PlanSlot[], realized: RealizedRange, notes: NoteRow[], today: string): PlanFeedback {
  const completions = new Map(realized.completions.map((c) => [c.session_id, c]));
  const minutes = new Map<string, number>();
  for (const match of realized.matches) {
    if (!isAttached(match) || match.activity.source === "strava") continue;
    const seconds = activityDuration(match.activity);
    if (seconds === null) continue;
    minutes.set(match.session_id, (minutes.get(match.session_id) ?? 0) + seconds / 60);
  }
  const result: Record<string, SlotFeedback> = {};
  for (const slot of slots) {
    if (!slot.session_id || slot.scheduled_date > today) continue;
    const planned = { minutes: slot.planned_minutes, expectedRpe: slot.expected_rpe === null ? null : Number(slot.expected_rpe) };
    const done = minutes.has(slot.session_id) ? Math.round(minutes.get(slot.session_id)!) : null;
    const completion = completions.get(slot.session_id);
    if (completion) {
      result[slot.slot] = {
        status: completion.status === "skipped" ? "missed" : completion.status,
        rpe: completion.rpe ?? null,
        minutes: done,
        planned,
      };
    } else if (done !== null) {
      const partial = slot.planned_minutes ? done < slot.planned_minutes * DONE_RATIO : false;
      result[slot.slot] = { status: partial ? "partial" : "done", rpe: null, minutes: done, planned };
    }
  }
  const flags: CalendarFlag[] = notes
    .filter((n): n is NoteRow & { kind: CalendarFlag["kind"] } => n.kind === "unavailable" || n.kind === "sick" || n.kind === "injured")
    .map((n) => ({ kind: n.kind, start: n.start_date, end: n.end_date }))
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end) || a.kind.localeCompare(b.kind));
  return { slots: result, notes: flags };
}

/** JSON aux clés triées : deux mêmes valeurs donnent le même texte. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    return `{${Object.keys(value)
      .sort()
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${stable((value as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

/**
 * Empreinte de tout ce dont dépend le plan : moteur, paramètres, seuils utiles, retours. Tant
 * qu’elle ne change pas, les séances à venir n’ont pas à être recalculées.
 */
export async function inputsDigest(params: AutoPlanParams, thresholds: AthleteThresholds, feedback: PlanFeedback): Promise<string> {
  const text = stable({
    engine: ENGINE_VERSION,
    params,
    thresholds: { run: thresholds.run?.thresholdPaceSPerKm ?? null, css: thresholds.swim?.cssSPer100m ?? null },
    feedback,
  });
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, "0")).join("");
}
