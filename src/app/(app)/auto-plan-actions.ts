"use server";

/**
 * Server Actions des plans automatiques. Le plan se calcule ici (src/lib/autoplan), puis la base
 * l’écrit en une transaction, avec les droits de l’athlète connecté (RLS, déclencheurs) : un plan
 * ne se crée, ne s’adapte et ne s’arrête que par l’athlète lui-même.
 */
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { done, fail, firstIssue, type ActionState } from "@/lib/action-state";
import { getProfile, getSession } from "@/lib/auth/dal";
import { buildAutoPlan, NO_FEEDBACK } from "@/lib/autoplan/engine";
import { inputsDigest } from "@/lib/autoplan/feedback";
import { AutoPlanInputSchema, raceLabel, toParams } from "@/lib/autoplan/goals";
import { InvalidAutoSession, planEvent, toItems } from "@/lib/autoplan/items";
import { getActiveAutoPlan, getPlanInputs } from "@/lib/data/auto-plan";
import { getThresholds } from "@/lib/data/athlete";
import { kickDeviceSync } from "@/lib/devices/deps";
import { friendlyError } from "@/lib/errors";
import { addDays, formatFullDate } from "@/lib/planning/dates";
import type { ServerSupabase } from "@/lib/supabase/server";
import { isMissingSchema, SCHEMA_PENDING_MESSAGE } from "@/lib/supabase/schema";
import { currentThresholds, toAthleteThresholds } from "@/lib/thresholds";
import { todayIn } from "@/lib/time";
import { parsePace } from "@/lib/workout/inputs";

async function sessionOrFail() {
  const session = await getSession();
  if (!session) redirect("/login");
  return session;
}

/** Champ facultatif d’un formulaire : vide ou absent, il vaut undefined. */
const optional = (value: FormDataEntryValue | null) => (typeof value === "string" && value.trim() !== "" ? value.trim().replace(",", ".") : undefined);

export async function createAutoPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = AutoPlanInputSchema.safeParse({
    goal: formData.get("goal"),
    level: formData.get("level"),
    raceName: optional(formData.get("raceName")),
    raceDate: formData.get("raceDate"),
    startDate: formData.get("startDate"),
    days: formData.getAll("days"),
    longDay: formData.get("longDay"),
    sessionsPerWeek: formData.get("sessionsPerWeek"),
    weeklyVolume: optional(formData.get("weeklyVolume")) ?? "0",
    trailKm: formData.get("goal") === "trail" ? optional(formData.get("trailKm")) : undefined,
    trailElevation: formData.get("goal") === "trail" ? optional(formData.get("trailElevation")) : undefined,
  });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const input = parsed.data;

  const { supabase, userId } = await sessionOrFail();
  const profile = await getProfile();
  const today = await todayIn(profile.timezone);
  if (input.startDate < today) return fail("Le plan ne peut pas commencer avant aujourd’hui.");

  const thresholds = toAthleteThresholds(currentThresholds(await getThresholds(supabase, userId), today));
  const params = toParams(input, thresholds.run?.thresholdPaceSPerKm);
  const plan = buildAutoPlan({ params, thresholds });
  let items;
  try {
    items = toItems(
      plan.sessions.filter((s) => s.date >= params.startDate),
      thresholds,
    );
  } catch (error) {
    if (error instanceof InvalidAutoSession) return fail("Le plan n’a pas pu être généré. Réessayez avec d’autres réglages.");
    throw error;
  }
  if (!items.length) return fail("Aucune séance à prévoir entre ces dates : choisissez une course plus lointaine.");

  const label = raceLabel(params);
  const { error } = await supabase.rpc("create_auto_plan", {
    p_params: params,
    p_start: params.startDate,
    p_race: params.raceDate,
    p_today: today,
    p_event: planEvent(params, label),
    p_sessions: items as never,
    p_inputs: await inputsDigest(params, thresholds, NO_FEEDBACK),
  });
  if (error) {
    if (isMissingSchema(error)) return fail(SCHEMA_PENDING_MESSAGE);
    return fail(friendlyError(error, "Le plan n’a pas pu être créé. Réessayez."));
  }
  await kickDeviceSync();
  refresh();
  return done(`Plan créé : ${items.length} séances ajoutées à votre calendrier, jusqu’à votre course le ${formatFullDate(params.raceDate)}.`);
}

export type SyncResult =
  | { status: "none" | "finished" | "up_to_date" }
  | { status: "synced"; inserted: number; replaced: number; removed: number; kept: number }
  | { status: "error"; message: string };

/** Recalcule le plan avec les derniers retours et met à jour les séances à venir qui ont changé. */
async function syncFor(supabase: ServerSupabase, userId: string, today: string, force: boolean): Promise<SyncResult> {
  const plan = await getActiveAutoPlan(supabase, userId);
  if (!plan || plan === "schema_pending") return { status: "none" };
  if (plan.race_date < today) return { status: "finished" };
  if (!plan.params) return { status: "error", message: "Ce plan ne peut plus être recalculé : arrêtez-le pour en créer un nouveau." };
  const inputs = await getPlanInputs(supabase, userId, plan, today);
  const digest = await inputsDigest(plan.params, inputs.thresholds, inputs.feedback);
  if (!force && digest === plan.inputs_digest) return { status: "up_to_date" };

  const from = addDays(today, 1);
  const built = buildAutoPlan({ params: plan.params, thresholds: inputs.thresholds, feedback: inputs.feedback });
  let items;
  try {
    items = toItems(
      built.sessions.filter((s) => s.date >= from),
      inputs.thresholds,
    );
  } catch (error) {
    if (error instanceof InvalidAutoSession) return { status: "error", message: "Le plan n’a pas pu être recalculé." };
    throw error;
  }
  const { data, error } = await supabase.rpc("sync_auto_plan", { p_plan: plan.id, p_from: from, p_sessions: items as never, p_inputs: digest });
  if (error) return { status: "error", message: friendlyError(error, "Le plan n’a pas pu être mis à jour. Réessayez.") };
  const counts = data as { inserted: number; replaced: number; removed: number; kept: number };
  return { status: "synced", ...counts };
}

/**
 * Mise à jour du plan à l’ouverture des pages (sans rien faire si aucun retour n’a changé), ou à
 * la demande (`force`). Le calendrier n’est rafraîchi que si des séances ont changé.
 */
export async function syncAutoPlan(options: { force?: boolean } = {}): Promise<SyncResult> {
  const session = await getSession();
  if (!session) return { status: "none" };
  const profile = await getProfile();
  const today = await todayIn(profile.timezone);
  const result = await syncFor(session.supabase, session.userId, today, options.force === true);
  if (result.status === "synced" && result.inserted + result.replaced + result.removed > 0) {
    await kickDeviceSync();
    refresh();
  } else if (options.force) {
    refresh();
  }
  return result;
}

const planId = z.uuid("Plan invalide.");

export async function stopAutoPlan(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const id = planId.safeParse(formData.get("planId"));
  if (!id.success) return fail("Plan invalide.");
  const { supabase } = await sessionOrFail();
  const profile = await getProfile();
  const today = await todayIn(profile.timezone);
  const { data, error } = await supabase.rpc("stop_auto_plan", { p_plan: id.data, p_from: addDays(today, 1) });
  if (error) return fail(friendlyError(error, "Le plan n’a pas pu être arrêté. Réessayez."));
  await kickDeviceSync();
  refresh();
  const removed = Number(data ?? 0);
  return done(
    removed
      ? `Plan arrêté : ${removed} séance${removed > 1 ? "s" : ""} à venir retirée${removed > 1 ? "s" : ""} de votre calendrier.`
      : "Plan arrêté. Vos séances restent dans votre calendrier.",
  );
}

// ---------------------------------------------------------------------------
// Résultats des tests du plan : ils deviennent des seuils (avec leur date), puis le plan se recalcule.
// ---------------------------------------------------------------------------

/** Part de la VMA tenue au seuil, en course à pied. */
const THRESHOLD_SHARE_OF_VMA = 0.86;

async function saveThreshold(supabase: ServerSupabase, athleteId: string, sport: string, metric: string, value: number, date: string, notes: string) {
  const row = { athlete_id: athleteId, sport, metric, value, effective_from: date, notes };
  const inserted = await supabase.from("athlete_thresholds").insert(row);
  if (inserted.error?.code === "23505") {
    const updated = await supabase.from("athlete_thresholds").update({ value, notes }).match({ athlete_id: athleteId, sport, metric, effective_from: date }).select("id");
    if (updated.error) return updated.error;
    if (!updated.data?.length) return { message: "Vous n’avez pas les droits pour modifier ce seuil.", code: "42501" };
    return null;
  }
  return inserted.error;
}

const vmaSchema = z.object({
  distance: z.coerce.number("Indiquez la distance en mètres.").int("Un nombre entier de mètres.").min(600, "Distance trop courte pour 6 minutes.").max(2700, "Distance trop longue pour 6 minutes."),
});

/** Test VMA de 6 minutes : distance parcourue → VMA → allure seuil (86 % de la VMA). */
export async function recordVmaTest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = vmaSchema.safeParse({ distance: optional(formData.get("distance")) });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const { supabase, userId } = await sessionOrFail();
  const profile = await getProfile();
  const today = await todayIn(profile.timezone);
  const vma = parsed.data.distance / 100;
  const pace = Math.round(3600 / (vma * THRESHOLD_SHARE_OF_VMA));
  const error = await saveThreshold(supabase, userId, "run", "threshold_pace_s_per_km", pace, today, `Test VMA : ${parsed.data.distance} m en 6 minutes (VMA ${String(vma).replace(".", ",")} km/h).`);
  if (error) return fail(friendlyError(error));
  await syncFor(supabase, userId, today, false);
  await kickDeviceSync();
  refresh();
  return done(`VMA ${String(vma).replace(".", ",")} km/h : allure seuil ${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, "0")} /km enregistrée dans votre profil. Vos allures sont recalculées.`);
}

const cssSchema = z.object({ t400: z.string().trim().min(1, "Indiquez le temps du 400 m."), t200: z.string().trim().min(1, "Indiquez le temps du 200 m.") });

/** Test de natation : 400 m et 200 m → CSS = (T400 − T200) / 2 par 100 m. */
export async function recordCssTest(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const parsed = cssSchema.safeParse({ t400: formData.get("t400"), t200: formData.get("t200") });
  if (!parsed.success) return fail(firstIssue(parsed.error));
  const t400 = parsePace(parsed.data.t400);
  const t200 = parsePace(parsed.data.t200);
  if (!t400 || !t200) return fail("Temps illisibles : minutes et secondes, par exemple 7:20.");
  if (t400 <= t200) return fail("Le 400 m doit prendre plus de temps que le 200 m.");
  const css = Math.round((t400 - t200) / 2);
  if (css < 50 || css > 300) return fail("Ces temps ne donnent pas une CSS plausible : vérifiez-les.");
  const { supabase, userId } = await sessionOrFail();
  const profile = await getProfile();
  const today = await todayIn(profile.timezone);
  const error = await saveThreshold(supabase, userId, "swim", "css_s_per_100m", css, today, `Test natation : 400 m en ${parsed.data.t400}, 200 m en ${parsed.data.t200}.`);
  if (error) return fail(friendlyError(error));
  await syncFor(supabase, userId, today, false);
  await kickDeviceSync();
  refresh();
  return done(`CSS ${Math.floor(css / 60)}:${String(css % 60).padStart(2, "0")} /100 m enregistrée dans votre profil. Vos allures de natation sont recalculées.`);
}
