/**
 * Plans automatiques : création en une transaction par l'athlète, mise à jour idempotente des
 * séances à venir, séances touchées par quelqu'un jamais réécrites ni recréées, arrêt du plan,
 * lecture par les coachs autorisés seulement, un seul envoi vers la montre par opération.
 */
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { as, asSuperuser, closeDb, createUser, DENIED, expectFailure, linkCoach, workoutJson, type TestUser } from "./helpers";

let athlete: TestUser;
let coach: TestUser;
let stranger: TestUser;
let other: TestUser;

const content = JSON.parse(workoutJson()) as Record<string, unknown>;
const item = (slot: string, date: string, title = `Séance ${slot}`, extra: Record<string, unknown> = {}) => ({
  slot,
  date,
  sport: "bike",
  title,
  objective: "endurance",
  description: "Pourquoi : construire l'endurance.",
  content,
  planned_duration_s: 3600,
  planned_distance_m: null,
  minutes: 60,
  expected_rpe: 3,
  ...extra,
});
const PARAMS = JSON.stringify({ version: 1, goal: "10k" });
const EVENT = JSON.stringify({ name: "10 km de Rodez", sport: "run", distance: "10 km" });

async function createPlan(user: TestUser, sessions: unknown[], start = "2027-03-01", race = "2027-04-25") {
  const { rows } = await as(user, "select public.create_auto_plan($1::jsonb, $2, $3, $4, $5::jsonb, $6::jsonb, 'inputs-1') as id", [
    PARAMS,
    start,
    race,
    "2027-02-27",
    EVENT,
    JSON.stringify(sessions),
  ]);
  return rows[0].id as string;
}

const sync = async (user: TestUser, plan: string, from: string, sessions: unknown[]) =>
  (await as(user, "select public.sync_auto_plan($1, $2, $3::jsonb, 'inputs-2') as r", [plan, from, JSON.stringify(sessions)])).rows[0].r as Record<string, number>;

const slots = async (plan: string) =>
  (
    await asSuperuser(
      `select a.slot, a.session_id, s.title, s.state, s.created_by, s.scheduled_date::text as date
       from public.auto_plan_sessions a left join public.planned_sessions s on s.id = a.session_id
       where a.plan_id = $1 order by a.slot`,
      [plan],
    )
  ).rows as { slot: string; session_id: string | null; title: string | null; state: string | null; created_by: string | null; date: string | null }[];

beforeAll(async () => {
  athlete = await createUser({ name: "Athlète plan auto" });
  coach = await createUser({ name: "Coach plan auto", coach: true });
  stranger = await createUser({ name: "Coach étranger plan auto", coach: true });
  other = await createUser({ name: "Autre athlète plan auto" });
  await linkCoach(coach, athlete);
});

afterAll(closeDb);

describe("plans automatiques", () => {
  let plan = "";
  const initial = [
    item("w00-q1-1", "2027-03-02"),
    item("w00-ef-1", "2027-03-04"),
    item("w01-q1-1", "2027-03-09"),
    item("w01-ef-1", "2027-03-11"),
    item("w01-sl-1", "2027-03-14"),
  ];

  it("l'athlète crée son plan : séances publiées à son nom, places, compétition, une transaction", async () => {
    plan = await createPlan(athlete, initial);
    const rows = await slots(plan);
    expect(rows.map((r) => r.slot)).toEqual(initial.map((i) => i.slot).sort());
    expect(rows.every((r) => r.state === "published" && r.created_by === athlete.id)).toBe(true);
    const event = (await as(athlete, "select e.name, e.priority, e.sport from public.auto_plans p join public.athlete_events e on e.id = p.event_id where p.id = $1", [plan])).rows;
    expect(event).toEqual([{ name: "10 km de Rodez", priority: "A", sport: "run" }]);
    // L'athlète voit ses séances dans son calendrier.
    expect((await as(athlete, "select count(*)::int as n from public.planned_sessions where athlete_id = $1", [athlete.id])).rows[0].n).toBe(5);
  });

  it("un seul plan en cours ; une séance hors des dates du plan est refusée, sans rien écrire", async () => {
    await expectFailure(createPlan(athlete, initial), /auto_plan_exists/);
    await expectFailure(createPlan(other, [item("w00-q1-1", "2027-02-01")]), /invalid_session_payload/);
    expect((await as(other, "select count(*)::int as n from public.auto_plans")).rows[0].n).toBe(0);
    expect((await as(other, "select count(*)::int as n from public.athlete_events")).rows[0].n).toBe(0);
  });

  it("mise à jour idempotente : rien ne change quand le plan veut ce qui est au calendrier", async () => {
    expect(await sync(athlete, plan, "2027-03-03", initial)).toEqual({ inserted: 0, replaced: 0, removed: 0, kept: 0 });
    expect((await as(athlete, "select inputs_digest from public.auto_plans where id = $1", [plan])).rows[0].inputs_digest).toBe("inputs-2");
  });

  it("remplace, retire et ajoute les séances à venir intactes ; ne revient pas sur le passé", async () => {
    const before = await slots(plan);
    const wanted = [
      item("w00-q1-1", "2027-03-02", "Passé réécrit"),
      item("w00-ef-1", "2027-03-04", "Footing allégé"),
      item("w01-q1-1", "2027-03-09"),
      item("w01-rec-1", "2027-03-10", "Nouvelle séance"),
      item("w01-sl-1", "2027-03-14"),
    ];
    expect(await sync(athlete, plan, "2027-03-03", wanted)).toEqual({ inserted: 1, replaced: 1, removed: 1, kept: 0 });
    const after = await slots(plan);
    expect(after.map((r) => [r.slot, r.title])).toEqual([
      ["w00-ef-1", "Footing allégé"],
      ["w00-q1-1", "Séance w00-q1-1"],
      ["w01-q1-1", "Séance w01-q1-1"],
      ["w01-rec-1", "Nouvelle séance"],
      ["w01-sl-1", "Séance w01-sl-1"],
    ]);
    // La séance passée garde son identifiant ; la séance identique aussi.
    expect(after.find((r) => r.slot === "w00-q1-1")!.session_id).toBe(before.find((r) => r.slot === "w00-q1-1")!.session_id);
    expect(after.find((r) => r.slot === "w01-q1-1")!.session_id).toBe(before.find((r) => r.slot === "w01-q1-1")!.session_id);
    expect((await as(athlete, "select count(*)::int as n from public.planned_sessions where title = 'Séance w01-ef-1'")).rows[0].n).toBe(0);
  });

  it("séance modifiée, déclarée ou supprimée par quelqu'un : laissée telle quelle, jamais recréée", async () => {
    const rows = await slots(plan);
    const id = (slot: string) => rows.find((r) => r.slot === slot)!.session_id!;
    // Le coach planifie : il modifie une séance du plan.
    await as(coach, "update public.planned_sessions set title = 'Modifiée par le coach' where id = $1", [id("w01-q1-1")]);
    // L'athlète déclare une séance (même à venir) et en supprime une autre.
    await as(athlete, "insert into public.session_completions (session_id, status, rpe) values ($1, 'done', 4)", [id("w01-rec-1")]);
    await as(athlete, "delete from public.planned_sessions where id = $1", [id("w01-sl-1")]);
    const wanted = [
      item("w01-q1-1", "2027-03-09", "Recalculée"),
      item("w01-rec-1", "2027-03-10", "Recalculée"),
      item("w01-sl-1", "2027-03-14", "Recalculée"),
      item("w00-ef-1", "2027-03-04", "Footing allégé"),
    ];
    expect(await sync(athlete, plan, "2027-03-03", wanted)).toEqual({ inserted: 0, replaced: 0, removed: 0, kept: 3 });
    const after = await slots(plan);
    expect(after.find((r) => r.slot === "w01-q1-1")!.title).toBe("Modifiée par le coach");
    expect(after.find((r) => r.slot === "w01-rec-1")!.title).toBe("Nouvelle séance");
    expect(after.find((r) => r.slot === "w01-sl-1")!.session_id).toBeNull();
  });

  it("lecture : l'athlète et son coach ; ni un autre coach, ni un visiteur", async () => {
    expect((await as(coach, "select count(*)::int as n from public.auto_plans where athlete_id = $1", [athlete.id])).rows[0].n).toBe(1);
    expect((await as(coach, "select count(*)::int as n from public.auto_plan_sessions where plan_id = $1", [plan])).rows[0].n).toBeGreaterThan(0);
    expect((await as(stranger, "select count(*)::int as n from public.auto_plans")).rows[0].n).toBe(0);
    expect((await as(stranger, "select count(*)::int as n from public.auto_plan_sessions")).rows[0].n).toBe(0);
    await expectFailure(as(null, "select 1 from public.auto_plans"), DENIED);
    await expectFailure(as(null, "select 1 from public.auto_plan_sessions"), DENIED);
  });

  it("écriture : l'athlète seul, ni le coach (même autorisé à planifier) ni un étranger", async () => {
    for (const user of [coach, stranger]) {
      await expectFailure(sync(user, plan, "2027-03-03", []), /auto_plan_not_found/);
      await expectFailure(as(user, "select public.stop_auto_plan($1, '2027-03-03')", [plan]), /auto_plan_not_found/);
      await expectFailure(as(user, "update public.auto_plans set status = 'stopped' where id = $1 returning id", [plan]).then((r) => {
        if (!r.rowCount) throw new Error("row-level security : aucune ligne");
      }), DENIED);
      await expectFailure(as(user, "insert into public.auto_plans (athlete_id, params, start_date, race_date) values ($1, '{}', '2027-03-01', '2027-04-25')", [athlete.id]), DENIED);
    }
    await expectFailure(as(null, "select public.sync_auto_plan($1, '2027-03-03', '[]'::jsonb)", [plan]), DENIED);
  });

  it("refuse une séance mal formée", async () => {
    await expectFailure(sync(athlete, plan, "2027-03-03", [{ ...item("w01-x-1", "2027-03-12"), slot: "pas une place" }]), /invalid_session_payload/);
    await expectFailure(sync(athlete, plan, "2027-03-03", [item("w01-x-1", "2027-03-12", "x", { content: { schemaVersion: 2 } })]), /check constraint|violates/);
  });

  it("arrêt : retire les séances à venir intactes, garde les autres, et le plan ne bouge plus", async () => {
    const removed = (await as(athlete, "select public.stop_auto_plan($1, '2027-03-03') as n", [plan])).rows[0].n;
    // w00-ef-1 (intacte) retirée ; w01-q1-1 (modifiée) et w01-rec-1 (déclarée) restent.
    expect(removed).toBe(1);
    const titles = (await as(athlete, "select title from public.planned_sessions where athlete_id = $1 order by scheduled_date", [athlete.id])).rows.map((r) => r.title);
    expect(titles).toEqual(["Séance w00-q1-1", "Modifiée par le coach", "Nouvelle séance"]);
    expect((await as(athlete, "select status from public.auto_plans where id = $1", [plan])).rows[0].status).toBe("stopped");
    await expectFailure(sync(athlete, plan, "2027-03-03", []), /auto_plan_not_active/);
    // Un nouveau plan est possible.
    const next = await createPlan(athlete, [item("w00-ef-1", "2027-03-16")], "2027-03-15", "2027-05-02");
    expect(next).not.toBe(plan);
  });
});

describe("envois vers la montre", () => {
  it("un seul envoi en file pour toute la création, une mise à jour ou un arrêt", async () => {
    const watcher = await createUser({ name: "Athlète plan auto montre" });
    await asSuperuser("insert into public.external_connections (athlete_id, provider, external_athlete_id) values ($1, 'intervals', $2)", [
      watcher.id,
      `i${watcher.id.slice(0, 6)}`,
    ]);
    const pending = async () =>
      (await asSuperuser("select count(*)::int as n from public.sync_jobs where athlete_id = $1 and kind = 'intervals_sync' and status = 'pending'", [watcher.id])).rows[0].n;
    const sessions = Array.from({ length: 12 }, (_, i) => item(`w0${Math.floor(i / 6)}-ef-${(i % 6) + 1}`, `2027-03-${String(2 + i).padStart(2, "0")}`));
    const id = await createPlan(watcher, sessions);
    expect(await pending()).toBe(1);
    await asSuperuser("delete from public.sync_jobs where athlete_id = $1", [watcher.id]);
    // Rien à changer : rien en file.
    await sync(watcher, id, "2027-03-05", sessions);
    expect(await pending()).toBe(0);
    await sync(watcher, id, "2027-03-05", sessions.map((s) => ({ ...s, title: `${s.title} bis` })));
    expect(await pending()).toBe(1);
    await asSuperuser("delete from public.sync_jobs where athlete_id = $1", [watcher.id]);
    await as(watcher, "select public.stop_auto_plan($1, '2027-03-05')", [id]);
    expect(await pending()).toBe(1);
    // Hors plan automatique, une séance publiée met toujours son envoi en file.
    await asSuperuser("delete from public.sync_jobs where athlete_id = $1", [watcher.id]);
    await as(watcher, "insert into public.planned_sessions (athlete_id, scheduled_date, sport, title, content, state) values ($1, '2027-03-20', 'bike', 'Seule', $2::jsonb, 'published')", [
      watcher.id,
      workoutJson(),
    ]);
    expect(await pending()).toBe(1);
  });
});

describe("plan calculé par le moteur", () => {
  it("s'écrit tel quel, puis s'adapte à une séance déclarée trop dure", async () => {
    const { buildAutoPlan } = await import("@/lib/autoplan/engine");
    const { toParams } = await import("@/lib/autoplan/goals");
    const { toItems } = await import("@/lib/autoplan/items");
    const runner = await createUser({ name: "Triathlète plan auto" });
    const thresholds = { run: { thresholdPaceSPerKm: 280 }, bike: { ftpW: 230 }, swim: { cssSPer100m: 110 } };
    const params = toParams(
      { goal: "tri-m", level: "intermediate", raceDate: "2027-06-13", startDate: "2027-03-01", days: [0, 1, 2, 3, 4, 5, 6], longDay: 6, sessionsPerWeek: 8, weeklyVolume: 7 },
      280,
    );
    const plan = buildAutoPlan({ params, thresholds });
    const items = toItems(plan.sessions, thresholds);
    const { rows } = await as(runner, "select public.create_auto_plan($1::jsonb, $2, $3, $4, $5::jsonb, $6::jsonb) as id", [
      JSON.stringify(params),
      params.startDate,
      params.raceDate,
      "2027-02-27",
      JSON.stringify({ name: "Triathlon M", sport: "triathlon", distance: "Distance M" }),
      JSON.stringify(items),
    ]);
    const id = rows[0].id as string;
    const stored = (await as(runner, "select count(*)::int as n, count(planned_duration_s)::int as timed from public.planned_sessions where athlete_id = $1", [runner.id])).rows[0];
    expect(stored.n).toBe(plan.sessions.length);
    expect(stored.timed).toBeGreaterThan(plan.sessions.length * 0.9);

    // Rien de nouveau : la mise à jour ne change rien.
    const from = "2027-03-03";
    expect(await sync(runner, id, from, items)).toEqual({ inserted: 0, replaced: 0, removed: 0, kept: 0 });

    // Deux séances de la première semaine jugées trop dures : la semaine 2 est allégée.
    const week = plan.weeks[0].sessions.filter((s) => s.date < from).slice(0, 2);
    expect(week).toHaveLength(2);
    const feedback = { slots: Object.fromEntries(week.map((s) => [s.slot, { status: "done" as const, rpe: 10, minutes: null }])), notes: [] };
    const adapted = buildAutoPlan({ params, thresholds, feedback });
    expect(adapted.weeks[1].adaptation?.factor).toBe(0.8);
    const result = await sync(runner, id, from, toItems(adapted.sessions, thresholds));
    expect(result.replaced).toBeGreaterThan(0);
    expect(result.inserted + result.removed + result.kept).toBe(0);
    const total = (await as(runner, "select coalesce(sum(planned_duration_s), 0)::int as s from public.planned_sessions where athlete_id = $1 and scheduled_date between '2027-03-08' and '2027-03-14'", [runner.id])).rows[0].s;
    const before = items.filter((i) => i.date >= "2027-03-08" && i.date <= "2027-03-14").reduce((sum, i) => sum + (i.planned_duration_s ?? 0), 0);
    expect(total).toBeLessThan(before);
  });
});

describe("suppression du compte", () => {
  it("le plan et ses places partent avec le compte de l'athlète", async () => {
    const leaver = await createUser({ name: "Athlète plan auto qui part" });
    const id = await createPlan(leaver, [item("w00-q1-1", "2027-03-02"), item("w00-ef-1", "2027-03-04")]);
    await as(leaver, "delete from public.planned_sessions where scheduled_date = '2027-03-04' and athlete_id = $1", [leaver.id]);
    await as(leaver, "select public.delete_my_account()");
    expect((await asSuperuser("select count(*)::int as n from public.auto_plans where athlete_id = $1", [leaver.id])).rows[0].n).toBe(0);
    expect((await asSuperuser("select count(*)::int as n from public.auto_plan_sessions where plan_id = $1", [id])).rows[0].n).toBe(0);
  });
});
