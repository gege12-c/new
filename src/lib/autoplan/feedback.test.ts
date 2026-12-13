import { describe, expect, it } from "vitest";
import type { RealizedRange } from "@/lib/activities/realization";
import type { CalendarActivity } from "@/lib/data/planning-types";
import { NO_FEEDBACK } from "./engine";
import { inputsDigest, planFeedback, type PlanSlot } from "./feedback";
import { toParams } from "./goals";

const slot = (name: string, session: string | null, date: string): PlanSlot => ({ slot: name, session_id: session, scheduled_date: date, planned_minutes: 60, expected_rpe: 3 });

function activity(id: string, source: CalendarActivity["source"], minutes: number): CalendarActivity {
  return {
    id,
    source,
    external_id: id,
    sport: "run",
    sport_detail: null,
    name: null,
    start_time: "2027-03-02T07:00:00Z",
    local_date: "2027-03-02",
    local_start_time: null,
    elapsed_s: minutes * 60,
    moving_s: minutes * 60,
    distance_m: null,
    elevation_gain_m: null,
    avg_hr: null,
    max_hr: null,
    avg_power: null,
    weighted_power: null,
    avg_speed_mps: null,
    trainer: null,
    device_name: null,
    expires_at: null,
  };
}

const match = (session: string, a: CalendarActivity, status: "auto" | "confirmed" | "proposed" = "auto") => ({ id: `m-${a.id}`, session_id: session, activity_id: a.id, status, score: 0.9, activity: a });

describe("retours pour le plan", () => {
  const slots = [
    slot("w00-q1-1", "s1", "2027-03-02"),
    slot("w00-ef-1", "s2", "2027-03-03"),
    slot("w00-q2-1", "s3", "2027-03-04"),
    slot("w00-sl-1", "s4", "2027-03-07"),
    slot("w00-rec-1", null, "2027-03-05"),
    slot("w01-q1-1", "s5", "2027-03-09"),
  ];
  const realized: RealizedRange = {
    activities: [],
    completions: [
      { session_id: "s1", athlete_id: "a", status: "done", rpe: 8, note: null, updated_at: "" },
      { session_id: "s2", athlete_id: "a", status: "skipped", rpe: null, note: null, updated_at: "" },
    ],
    matches: [match("s1", activity("fit", "fit_upload", 55)), match("s3", activity("strava", "strava", 60)), match("s4", activity("watch", "intervals", 40)), match("s5", activity("next", "intervals", 60))],
  };

  it("lit les déclarations, les activités hors Strava, et rien de Strava", () => {
    const feedback = planFeedback(slots, realized, [], "2027-03-08");
    expect(feedback.slots).toEqual({
      "w00-q1-1": { status: "done", rpe: 8, minutes: 55, planned: { minutes: 60, expectedRpe: 3 } },
      "w00-ef-1": { status: "missed", rpe: null, minutes: null, planned: { minutes: 60, expectedRpe: 3 } },
      // 40 minutes sur 60 prévues : partielle.
      "w00-sl-1": { status: "partial", rpe: null, minutes: 40, planned: { minutes: 60, expectedRpe: 3 } },
    });
  });

  it("ne garde que les notes utiles au plan, triées", () => {
    const notes = [
      { kind: "travel", start_date: "2027-03-01", end_date: "2027-03-02" },
      { kind: "sick", start_date: "2027-03-04", end_date: "2027-03-05" },
      { kind: "unavailable", start_date: "2027-03-01", end_date: "2027-03-01" },
    ];
    expect(planFeedback(slots, realized, notes, "2027-03-08").notes).toEqual([
      { kind: "unavailable", start: "2027-03-01", end: "2027-03-01" },
      { kind: "sick", start: "2027-03-04", end: "2027-03-05" },
    ]);
  });

  it("empreinte stable, qui change avec les retours, les seuils utiles ou les paramètres", async () => {
    const params = toParams({ goal: "10k", level: "intermediate", raceDate: "2027-04-18", startDate: "2027-03-01", days: [1, 3, 5, 6], longDay: 6, sessionsPerWeek: 4, weeklyVolume: 25 }, undefined);
    const base = await inputsDigest(params, {}, NO_FEEDBACK);
    expect(base).toMatch(/^[0-9a-f]{64}$/);
    expect(await inputsDigest({ ...params }, { bike: { ftpW: 250 } }, { slots: {}, notes: [] })).toBe(base);
    expect(await inputsDigest(params, { run: { thresholdPaceSPerKm: 270 } }, NO_FEEDBACK)).not.toBe(base);
    expect(await inputsDigest(params, {}, planFeedback(slots, realized, [], "2027-03-08"))).not.toBe(base);
    expect(await inputsDigest({ ...params, sessionsPerWeek: 5 }, {}, NO_FEEDBACK)).not.toBe(base);
  });
});
