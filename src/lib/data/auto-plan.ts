/** Lectures des plans automatiques. La RLS limite les résultats à ce que l’appelant peut voir. */
import "server-only";
import { withoutStrava } from "@/lib/activities/realization";
import { planFeedback, type PlanSlot } from "@/lib/autoplan/feedback";
import { AutoPlanParamsSchema, type AutoPlanParams } from "@/lib/autoplan/goals";
import type { PlanFeedback } from "@/lib/autoplan/engine";
import { getThresholds } from "@/lib/data/athlete";
import { getRealizedInRange } from "@/lib/data/activities";
import type { ServerSupabase } from "@/lib/supabase/server";
import { isMissingSchema } from "@/lib/supabase/schema";
import { currentThresholds, toAthleteThresholds } from "@/lib/thresholds";
import type { AthleteThresholds } from "@/lib/workout/zones";

export interface AutoPlanRow {
  id: string;
  status: string;
  /** Null : paramètres illisibles (plan d’une version future ou abîmé) ; le plan peut seulement être arrêté. */
  params: AutoPlanParams | null;
  start_date: string;
  race_date: string;
  event_id: string | null;
  inputs_digest: string | null;
  synced_at: string | null;
  created_at: string;
}

/** Plan en cours de l’athlète ; "schema_pending" tant que la base n’a pas la table. */
export async function getActiveAutoPlan(supabase: ServerSupabase, athleteId: string): Promise<AutoPlanRow | null | "schema_pending"> {
  const { data, error } = await supabase
    .from("auto_plans")
    .select("id, status, params, start_date, race_date, event_id, inputs_digest, synced_at, created_at")
    .eq("athlete_id", athleteId)
    .eq("status", "active")
    .maybeSingle();
  if (error) {
    if (isMissingSchema(error)) return "schema_pending";
    throw error;
  }
  if (!data) return null;
  const params = AutoPlanParamsSchema.safeParse(data.params);
  return { ...data, params: params.success ? params.data : null };
}

export async function getPlanSlots(supabase: ServerSupabase, planId: string): Promise<PlanSlot[]> {
  const { data, error } = await supabase
    .from("auto_plan_sessions")
    .select("slot, session_id, scheduled_date, planned_minutes, expected_rpe")
    .eq("plan_id", planId)
    .order("scheduled_date", { ascending: true });
  if (error) throw error;
  return (data ?? []).map((row) => ({ ...row, expected_rpe: row.expected_rpe === null ? null : Number(row.expected_rpe) }));
}

export interface PlanInputs {
  slots: PlanSlot[];
  thresholds: AthleteThresholds;
  feedback: PlanFeedback;
}

/**
 * Tout ce dont dépend le calcul du plan : places des séances, seuils en vigueur, retours de
 * l’athlète (déclarations, activités hors Strava) et notes du calendrier sur la période du plan.
 */
export async function getPlanInputs(supabase: ServerSupabase, athleteId: string, plan: AutoPlanRow, today: string): Promise<PlanInputs> {
  const until = today < plan.race_date ? today : plan.race_date;
  const [slots, thresholdRows, realized, notes] = await Promise.all([
    getPlanSlots(supabase, plan.id),
    getThresholds(supabase, athleteId),
    until >= plan.start_date ? getRealizedInRange(supabase, athleteId, plan.start_date, until) : Promise.resolve({ activities: [], matches: [], completions: [] }),
    supabase
      .from("calendar_notes")
      .select("kind, start_date, end_date")
      .eq("athlete_id", athleteId)
      .in("kind", ["unavailable", "sick", "injured"])
      .lte("start_date", plan.race_date)
      .gte("end_date", plan.start_date),
  ]);
  if (notes.error && !isMissingSchema(notes.error)) throw notes.error;
  const thresholds = toAthleteThresholds(currentThresholds(thresholdRows, today));
  return { slots, thresholds, feedback: planFeedback(slots, withoutStrava(realized), notes.data ?? [], today) };
}
