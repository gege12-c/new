import { describe, expect, it } from "vitest";
import { addDays, weekdayIndex } from "@/lib/planning/dates";
import { computeTotals, expandWorkout } from "@/lib/workout/compute";
import { WorkoutSchema } from "@/lib/workout/schema";
import type { AthleteThresholds } from "@/lib/workout/zones";
import { adaptationText, buildAutoPlan, feelOf, phases, schedule, type AutoPlan, type PlanFeedback, type SlotFeedback } from "./engine";
import { AUTO_GOALS, AUTO_LEVELS, toParams, type AutoGoal, type AutoPlanInput, type AutoPlanParams } from "./goals";

const NONE: AthleteThresholds = {};
const FULL: AthleteThresholds = { run: { thresholdPaceSPerKm: 270 }, bike: { ftpW: 250 }, swim: { cssSPer100m: 105 } };

function params(overrides: Partial<AutoPlanInput> = {}, threshold?: number): AutoPlanParams {
  const input: AutoPlanInput = {
    goal: "10k",
    level: "intermediate",
    raceDate: "2027-04-18",
    startDate: "2027-01-04",
    days: [1, 3, 5, 6],
    longDay: 6,
    sessionsPerWeek: 4,
    weeklyVolume: 25,
    ...overrides,
  };
  return toParams(input, threshold);
}

const plan = (p: AutoPlanParams, thresholds: AthleteThresholds = NONE, feedback?: PlanFeedback) => buildAutoPlan({ params: p, thresholds, feedback });

describe("phases", () => {
  it("place base, développement, spécifique, affûtage et course, avec une récupération toutes les quatre semaines", () => {
    const info = phases(16, 2);
    expect(info.map((o) => o.phase)).toEqual([
      "base", "base", "base", "base", "dev", "dev", "dev", "dev", "dev", "spe", "spe", "spe", "spe", "aff", "aff", "race",
    ]);
    expect(info.filter((o) => o.recovery).map((_, i) => i)).toHaveLength(3);
    expect(info[3].recovery && info[7].recovery && info[11].recovery).toBe(true);
  });

  it("condense un plan court sans planter", () => {
    expect(phases(3, 2).map((o) => o.phase)).toEqual(["spe", "aff", "race"]);
    expect(phases(2, 1).map((o) => o.phase)).toEqual(["spe", "race"]);
  });
});

describe("placement des séances", () => {
  it("n’utilise que les jours disponibles et met la sortie longue le jour choisi", () => {
    const roles = ["Q1", "EF", "Q2", "SL"];
    const placed = schedule(roles, [1, 3, 5, 6], 6);
    expect(placed[3].day).toBe(6);
    for (const p of placed) expect([1, 3, 5, 6]).toContain(p.day);
    // Deux séances de qualité jamais deux jours de suite.
    expect(Math.abs(placed[0].day - placed[2].day)).toBeGreaterThan(1);
  });

  it("met deux séances le même jour en triathlon quand les jours manquent, la natation d’abord", () => {
    const roles = ["SW1", "B1", "R1", "SW2", "RE", "BL", "RL"];
    const placed = schedule(roles, [0, 2, 4, 5, 6], 5);
    const days = placed.map((p) => p.day);
    expect(new Set(days).size).toBeLessThan(days.length);
    for (let i = 0; i < roles.length; i++) {
      if (roles[i].startsWith("SW")) expect(placed[i].slot).toBe(0);
    }
  });
});

describe("plans générés", () => {
  const cases: [AutoGoal, AutoPlanInput["level"], boolean][] = [];
  for (const goal of AUTO_GOALS) for (const level of AUTO_LEVELS) for (const full of [false, true]) cases.push([goal, level, full]);

  it.each(cases)("%s, niveau %s, seuils %s : séances valides, datées et calculables", (goal, level, full) => {
    const tri = goal.startsWith("tri-");
    const p = params(
      {
        goal,
        level,
        sessionsPerWeek: tri ? 7 : 5,
        days: tri ? [0, 1, 2, 3, 4, 5, 6] : [0, 1, 3, 5, 6],
        weeklyVolume: tri ? 6 : 30,
        ...(goal === "trail" ? { trailKm: 42, trailElevation: 2000 } : {}),
      },
      full ? FULL.run!.thresholdPaceSPerKm : undefined,
    );
    const result = plan(p, full ? FULL : NONE);
    expect(result.weeks).toHaveLength(15);
    const slots = new Set<string>();
    let races = 0;
    for (const s of result.sessions) {
      const parsed = WorkoutSchema.safeParse(s.content);
      if (!parsed.success) throw new Error(`${s.slot} ${s.title} : ${parsed.error.issues[0]?.message}`);
      expect(expandWorkout(parsed.data).length).toBeGreaterThan(0);
      expect(s.date >= p.startDate && s.date <= p.raceDate).toBe(true);
      expect(slots.has(s.slot)).toBe(false);
      slots.add(s.slot);
      expect(s.slot).toMatch(/^w[0-9]{2}-[a-z0-9-]{1,30}$/);
      expect(s.description.length).toBeLessThanOrEqual(4000);
      expect(s.title.length).toBeLessThanOrEqual(120);
      if (s.race) {
        races++;
        expect(s.date).toBe(p.raceDate);
        expect(s.objective).toBe("race");
      } else {
        expect(p.days).toContain(weekdayIndex(s.date));
        expect(s.minutes).toBeGreaterThan(0);
      }
      // Durée calculable, sauf la course elle-même (en distance) et la natation sans CSS.
      const totals = computeTotals(parsed.data, full ? FULL : NONE);
      if (!s.race && (full || s.sport !== "swim")) {
        if (!["exact", "estimated"].includes(totals.duration.status)) throw new Error(`${s.slot} ${s.title} : durée ${totals.duration.status}`);
      }
    }
    expect(races).toBe(1);
    // Charge croissante jusqu’au pic, puis affûtage.
    const minutes = result.weeks.map((w) => w.minutes);
    expect(Math.max(...minutes)).toBe(result.peakMinutes);
    expect(minutes[13]).toBeLessThan(result.peakMinutes);
  });

  it("est déterministe", () => {
    const p = params({ goal: "tri-m", sessionsPerWeek: 8, days: [0, 1, 2, 3, 4, 5, 6], weeklyVolume: 7 });
    expect(JSON.stringify(plan(p, FULL))).toBe(JSON.stringify(plan(p, FULL)));
  });

  it("donne les allures en % du seuil quand l’athlète a une allure seuil, sinon à l’effort ressenti", () => {
    const targetsOf = (result: AutoPlan) =>
      result.sessions
        .filter((s) => s.sport === "run" && !s.test)
        .flatMap((s) => expandWorkout(s.content).flatMap((f) => f.step.targets.map((t) => `${t.metric}.${t.unit}`)));
    expect(new Set(targetsOf(plan(params(), NONE)))).toEqual(new Set(["rpe.scale"]));
    expect(new Set(targetsOf(plan(params({}, 270), FULL)))).toEqual(new Set(["pace.percent_threshold"]));
  });

  it("prévoit un test VMA la première semaine sans allure seuil, et un test de natation sans CSS", () => {
    expect(plan(params(), NONE).weeks[0].sessions.some((s) => s.test === "vma")).toBe(true);
    expect(plan(params({}, 270), FULL).weeks[0].sessions.some((s) => s.test === "vma")).toBe(false);
    const tri = params({ goal: "tri-s", sessionsPerWeek: 6, days: [0, 1, 2, 3, 4, 5, 6], weeklyVolume: 5 });
    expect(plan(tri, NONE).weeks[0].sessions.some((s) => s.test === "css")).toBe(true);
  });

  it("ne commence pas avant la date de début", () => {
    const p = params({ startDate: "2027-01-07" });
    const result = plan(p);
    expect(result.sessions.every((s) => s.date >= "2027-01-07")).toBe(true);
    expect(result.weeks[0].sessions.length).toBeLessThan(4);
  });

  it("alterne course et marche pour un débutant au faible volume", () => {
    const result = plan(params({ level: "beginner", weeklyVolume: 5 }));
    expect(result.warnings.join(" ")).toMatch(/course et marche/);
    expect(result.weeks[0].sessions.every((s) => /course-marche/i.test(s.title))).toBe(true);
  });

  it("prévient quand les jours disponibles ne permettent pas toutes les séances", () => {
    const result = plan(params({ sessionsPerWeek: 6, days: [1, 3, 6] }));
    expect(result.sessionsPerWeek).toBe(3);
    expect(result.warnings[0]).toMatch(/3 jours disponibles/);
  });
});

describe("adaptation", () => {
  const base = params({}, 270);
  const reference = plan(base, FULL);
  // Semaine 1 (deuxième semaine, base) : séances et leurs places.
  const week = reference.weeks[1];
  const key = week.sessions.filter((s) => s.key);
  const fb = (status: SlotFeedback["status"], rpe: number | null = null): SlotFeedback => ({ status, rpe, minutes: null });
  const withSlots = (slots: Record<string, SlotFeedback>, notes: PlanFeedback["notes"] = []) => plan(base, FULL, { slots, notes });

  it("lit l’effort ressenti par rapport à l’effort attendu", () => {
    expect(feelOf(6, 3)).toBe("too_hard");
    expect(feelOf(5, 3)).toBe("hard");
    expect(feelOf(4, 3)).toBe("ok");
    expect(feelOf(5, 7.5)).toBe("too_easy");
    expect(feelOf(null, 3)).toBeNull();
    expect(feelOf(9, null)).toBeNull();
  });

  it("deux séances trop dures : semaine suivante allégée de 20 %, séances plus faciles", () => {
    const slots = Object.fromEntries(week.sessions.slice(0, 2).map((s) => [s.slot, fb("done", 10)]));
    const result = withSlots(slots);
    const next = result.weeks[2];
    expect(next.adaptation).toEqual({ factor: 0.8, easier: true, reason: "deux séances jugées trop dures" });
    expect(next.minutes).toBeLessThan(reference.weeks[2].minutes);
    expect(next.sessions.filter((s) => s.key)).toHaveLength(1);
    expect(adaptationText(next.adaptation!)).toBe("Semaine allégée de 20 %, séances plus faciles : deux séances jugées trop dures.");
    // La semaine d’après revient au plan.
    expect(result.weeks[3].adaptation).toBeNull();
  });

  it("une séance trop dure allège les séances de qualité qui suivent dans la semaine", () => {
    const first = week.sessions[0];
    const result = withSlots({ [first.slot]: fb("done", 10) });
    const later = result.weeks[1].sessions.filter((s) => s.date > first.date && reference.weeks[1].sessions.find((r) => r.slot === s.slot)?.key);
    expect(later.length).toBeGreaterThan(0);
    for (const s of later) expect(s.light).toBe("hard");
    expect(result.weeks[2].adaptation?.factor).toBe(0.9);
  });

  it("moins de 60 % du temps prévu fait : semaine suivante allégée de 15 %", () => {
    const slots = Object.fromEntries(week.sessions.map((s, i) => [s.slot, fb(i < 3 ? "missed" : "done", 4)]));
    expect(withSlots(slots).weeks[2].adaptation?.factor).toBe(0.85);
  });

  it("séances trop faciles : semaine suivante renforcée de 5 %", () => {
    expect(key).toHaveLength(2);
    const slots = Object.fromEntries(week.sessions.map((s) => [s.slot, fb("done", s.key ? Math.max(1, Math.floor((s.expectedRpe ?? 5) - 3)) : 3)]));
    expect(withSlots(slots).weeks[2].adaptation).toEqual({ factor: 1.05, easier: false, reason: "vos séances semblaient trop faciles" });
  });

  it("utilise l’effort attendu de la séance telle qu’elle était au calendrier", () => {
    const s = key[0];
    const asPlanned = withSlots({ [s.slot]: { ...fb("done", 7), planned: { minutes: s.minutes, expectedRpe: 2 } } });
    expect(asPlanned.weeks[2].adaptation?.reason).toBe("une séance jugée trop dure");
    const asPlan = withSlots({ [s.slot]: fb("done", 7) });
    expect(asPlan.weeks[2].adaptation).toBeNull();
  });

  it("blessure notée : séances du jour allégées, semaine suivante allégée de 20 %", () => {
    const day = week.sessions[1].date;
    const result = withSlots({}, [{ kind: "injured", start: day, end: day }]);
    const hit = result.weeks[1].sessions.find((s) => s.date === day)!;
    expect(hit.light).toBe("pain");
    expect(hit.description).toMatch(/professionnel de santé/);
    expect(result.weeks[2].adaptation).toEqual({ factor: 0.8, easier: true, reason: "une blessure ou une maladie est notée dans votre calendrier" });
  });

  it("jour indisponible : pas de séance ce jour-là", () => {
    const day = week.sessions[0].date;
    const result = withSlots({}, [{ kind: "unavailable", start: day, end: addDays(day, 1) }]);
    expect(result.weeks[1].sessions.some((s) => s.date === day)).toBe(false);
    expect(result.weeks[1].skipped).toBeGreaterThan(0);
  });

  it("ne change rien sans retour", () => {
    expect(JSON.stringify(withSlots({}))).toBe(JSON.stringify(reference));
  });
});
