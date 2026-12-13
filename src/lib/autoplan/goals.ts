/**
 * Plans automatiques : objectifs, niveaux et paramètres saisis par l’athlète.
 *
 * Un plan automatique va du début choisi jusqu’au jour de la course, semaine par semaine, et
 * s’adapte ensuite aux retours de l’athlète (voir ./engine.ts et docs/AUTO_PLANS.md).
 */
import { z } from "zod";
import { daysBetween, isISODate, startOfWeek } from "@/lib/planning/dates";

export const AUTO_GOALS = ["5k", "10k", "semi", "mara", "trail", "tri-s", "tri-m", "tri-l", "tri-xl"] as const;
export type AutoGoal = (typeof AUTO_GOALS)[number];
export type TriGoal = Extract<AutoGoal, `tri-${string}`>;
export type RoadGoal = Extract<AutoGoal, "5k" | "10k" | "semi" | "mara">;

export const AUTO_LEVELS = ["beginner", "intermediate", "advanced"] as const;
export type AutoLevel = (typeof AUTO_LEVELS)[number];

export const GOAL_LABELS: Record<AutoGoal, string> = {
  "5k": "5 km",
  "10k": "10 km",
  semi: "Semi-marathon",
  mara: "Marathon",
  trail: "Trail",
  "tri-s": "Triathlon S",
  "tri-m": "Triathlon M",
  "tri-l": "Triathlon L (70.3)",
  "tri-xl": "Ironman",
};

export const LEVEL_LABELS: Record<AutoLevel, string> = {
  beginner: "Débutant",
  intermediate: "Intermédiaire",
  advanced: "Confirmé",
};

export const LEVEL_HINTS: Record<AutoLevel, string> = {
  beginner: "Vous débutez ou reprenez après une longue pause.",
  intermediate: "Vous vous entraînez régulièrement depuis plusieurs mois.",
  advanced: "Vous vous entraînez beaucoup et visez un chrono.",
};

export const isTriGoal = (goal: AutoGoal): goal is TriGoal => goal.startsWith("tri-");
export const isRoadGoal = (goal: AutoGoal): goal is RoadGoal => goal === "5k" || goal === "10k" || goal === "semi" || goal === "mara";

/** Séances par semaine possibles : de 3 à 6 en course à pied, de 4 à 10 en triathlon. */
export const SESSIONS_RANGE = { run: [3, 6], tri: [4, 10] } as const;

/** Nombre maximal de semaines d’un plan : une course dans l’année. */
export const MAX_PLAN_WEEKS = 52;

/** Semaines du plan : de la semaine du début à celle de la course, comprises. */
export function planWeeks(startDate: string, raceDate: string): number {
  return Math.floor(daysBetween(startOfWeek(startDate), startOfWeek(raceDate)) / 7) + 1;
}

const isoDate = z.string().refine(isISODate, "Date invalide.");
const weekday = z.coerce.number().int().min(0).max(6);

/**
 * Ce que l’athlète saisit. Le volume actuel est en kilomètres par semaine en course à pied et en
 * trail, en heures par semaine en triathlon.
 */
export const AutoPlanInputSchema = z
  .object({
    goal: z.enum(AUTO_GOALS, "Choisissez un objectif."),
    level: z.enum(AUTO_LEVELS, "Choisissez votre niveau."),
    raceName: z
      .string()
      .trim()
      .max(120, "120 caractères maximum.")
      .transform((v) => (v ? v : undefined))
      .optional(),
    raceDate: isoDate,
    startDate: isoDate,
    days: z
      .array(weekday)
      .transform((days) => [...new Set(days)].sort((a, b) => a - b))
      .pipe(z.array(z.number()).min(3, "Choisissez au moins trois jours d’entraînement.")),
    longDay: weekday,
    sessionsPerWeek: z.coerce.number().int().min(3, "Trois séances par semaine au minimum.").max(10, "Dix séances par semaine au maximum."),
    weeklyVolume: z.coerce.number().min(0, "Le volume ne peut pas être négatif.").max(250, "Volume hors limites."),
    trailKm: z.coerce.number().min(5, "Un trail de 5 km au moins.").max(250, "250 km au plus.").optional(),
    trailElevation: z.coerce.number().min(0).max(12000, "12 000 m de dénivelé au plus.").optional(),
  })
  .superRefine((input, ctx) => {
    if (daysBetween(input.startDate, input.raceDate) < 14) {
      ctx.addIssue({ code: "custom", path: ["raceDate"], message: "La course doit avoir lieu au moins deux semaines après le début du plan." });
    } else if (planWeeks(input.startDate, input.raceDate) > MAX_PLAN_WEEKS) {
      ctx.addIssue({ code: "custom", path: ["raceDate"], message: "Choisissez une course dans les douze mois qui suivent le début du plan." });
    }
    if (input.goal === "trail" && input.trailKm === undefined) {
      ctx.addIssue({ code: "custom", path: ["trailKm"], message: "Indiquez la distance du trail." });
    }
    if (isTriGoal(input.goal) && input.weeklyVolume > 40) {
      ctx.addIssue({ code: "custom", path: ["weeklyVolume"], message: "En triathlon, le volume s’indique en heures par semaine (40 au plus)." });
    }
  });

export type AutoPlanInput = z.infer<typeof AutoPlanInputSchema>;

/**
 * Paramètres enregistrés avec le plan : la saisie, plus la vitesse de référence en course à pied
 * figée à la création (elle convertit le volume en kilomètres en temps d’entraînement ; la changer
 * ensuite déplacerait toute la charge du plan).
 */
export const AutoPlanParamsSchema = z.object({
  version: z.literal(1),
  goal: z.enum(AUTO_GOALS),
  level: z.enum(AUTO_LEVELS),
  raceName: z.string().max(120).optional(),
  raceDate: isoDate,
  startDate: isoDate,
  days: z.array(z.int().min(0).max(6)).min(3).max(7),
  longDay: z.int().min(0).max(6),
  sessionsPerWeek: z.int().min(3).max(10),
  weeklyVolume: z.number().min(0).max(250),
  trailKm: z.number().min(5).max(250).optional(),
  trailElevation: z.number().min(0).max(12000).optional(),
  /** Vitesse au seuil en course à pied (km/h) à la création : mesurée, ou estimée selon le niveau. */
  refRunKmh: z.number().min(4).max(30),
});

export type AutoPlanParams = z.infer<typeof AutoPlanParamsSchema>;

/** Vitesse au seuil par défaut, selon le niveau (km/h), quand l’athlète n’a pas d’allure seuil. */
export const DEFAULT_THRESHOLD_KMH: Record<AutoLevel, number> = { beginner: 9.5, intermediate: 11.6, advanced: 13.8 };

export function toParams(input: AutoPlanInput, runThresholdSPerKm: number | undefined): AutoPlanParams {
  const refRunKmh = runThresholdSPerKm ? Math.round((3600 / runThresholdSPerKm) * 100) / 100 : DEFAULT_THRESHOLD_KMH[input.level];
  return {
    version: 1,
    goal: input.goal,
    level: input.level,
    ...(input.raceName ? { raceName: input.raceName } : {}),
    raceDate: input.raceDate,
    startDate: input.startDate,
    days: input.days,
    longDay: input.longDay,
    sessionsPerWeek: input.sessionsPerWeek,
    weeklyVolume: input.weeklyVolume,
    ...(input.goal === "trail" && input.trailKm !== undefined ? { trailKm: input.trailKm, trailElevation: input.trailElevation ?? 0 } : {}),
    refRunKmh: Math.min(30, Math.max(4, refRunKmh)),
  };
}

/** Nom de la course par défaut. */
export function raceLabel(params: Pick<AutoPlanParams, "goal" | "raceName" | "trailKm">): string {
  if (params.raceName) return params.raceName;
  if (params.goal === "trail" && params.trailKm) return `Trail de ${Math.round(params.trailKm)} km`;
  return GOAL_LABELS[params.goal];
}
