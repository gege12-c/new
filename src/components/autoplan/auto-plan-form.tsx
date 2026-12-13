"use client";

import { useActionState, useState } from "react";
import { createAutoPlan } from "@/app/(app)/auto-plan-actions";
import { TextLink } from "@/components/ui/button";
import { FormMessage, Notice } from "@/components/ui/feedback";
import { Field, Input, Select } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { idle } from "@/lib/action-state";
import { AUTO_GOALS, AUTO_LEVELS, GOAL_LABELS, isTriGoal, LEVEL_HINTS, LEVEL_LABELS, SESSIONS_RANGE, type AutoGoal, type AutoLevel } from "@/lib/autoplan/goals";
import { cn } from "@/lib/utils";

const DAYS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];

const chip =
  "flex min-h-10 cursor-pointer items-center justify-center rounded-[8px] border border-line-strong bg-surface px-2 text-center text-[14px] font-semibold text-ink-soft transition-colors hover:bg-surface-2 " +
  "peer-checked:border-ink peer-checked:bg-ink peer-checked:text-canvas peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-ink";

export interface AutoPlanFormDefaults {
  raceName: string;
  raceDate: string;
  goal: AutoGoal;
}

/**
 * Création d’un plan automatique : objectif, date de course, niveau, volume actuel, jours
 * disponibles. Le plan est calculé et écrit côté serveur ; rien n’est enregistré avant l’envoi.
 */
export function AutoPlanForm({
  today,
  defaults,
  thresholds,
}: {
  today: string;
  defaults: AutoPlanFormDefaults;
  thresholds: { run: boolean; css: boolean; ftp: boolean };
}) {
  const [state, action] = useActionState(createAutoPlan, idle);
  const [goal, setGoal] = useState<AutoGoal>(defaults.goal);
  const [level, setLevel] = useState<AutoLevel>("intermediate");
  const [days, setDays] = useState<number[]>([1, 3, 5, 6]);
  const tri = isTriGoal(goal);
  const [min, max] = tri ? SESSIONS_RANGE.tri : SESSIONS_RANGE.run;
  const [sessions, setSessions] = useState(isTriGoal(defaults.goal) ? 7 : 4);
  const perWeek = Math.min(max, Math.max(min, sessions));
  const maxFromDays = Math.min(max, tri ? days.length * 2 : days.length);
  const [longDay, setLongDay] = useState(6);

  return (
    <form action={action} className="space-y-6">
      <fieldset>
        <legend className="heading text-[17px]">Votre objectif</legend>
        <div className="mt-2 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-5">
          {AUTO_GOALS.map((value) => (
            <label key={value} className="relative">
              <input
                type="radio"
                name="goal"
                value={value}
                checked={goal === value}
                onChange={() => {
                  if (isTriGoal(value) !== tri) setSessions(isTriGoal(value) ? 7 : 4);
                  setGoal(value);
                }}
                className="peer sr-only"
              />
              <span className={chip}>{GOAL_LABELS[value]}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {goal === "trail" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Distance du trail (km)" htmlFor="ap-trail-km">
            <Input id="ap-trail-km" name="trailKm" inputMode="decimal" required placeholder="42" />
          </Field>
          <Field label="Dénivelé positif (m)" htmlFor="ap-trail-dplus" hint="Laissez vide s’il est faible.">
            <Input id="ap-trail-dplus" name="trailElevation" inputMode="numeric" placeholder="2000" />
          </Field>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Date de la course" htmlFor="ap-race-date" hint="Au moins deux semaines après le début du plan.">
          <Input id="ap-race-date" name="raceDate" type="date" required min={today} defaultValue={defaults.raceDate} />
        </Field>
        <Field label="Nom de la course" htmlFor="ap-race-name" hint="Facultatif. Ajoutée à vos compétitions si elle n’y est pas.">
          <Input id="ap-race-name" name="raceName" maxLength={120} defaultValue={defaults.raceName} placeholder={GOAL_LABELS[goal]} />
        </Field>
        <Field label="Début du plan" htmlFor="ap-start" hint="Les séances commencent ce jour-là.">
          <Input id="ap-start" name="startDate" type="date" required min={today} defaultValue={today} />
        </Field>
        <Field
          label={tri ? "Volume actuel (heures par semaine)" : "Volume actuel (km par semaine)"}
          htmlFor="ap-volume"
          hint={tri ? "Les trois disciplines ensemble, en moyenne ces dernières semaines." : "En moyenne ces dernières semaines ; 0 si vous ne courez pas."}
        >
          <Input id="ap-volume" name="weeklyVolume" inputMode="decimal" required defaultValue={tri ? "5" : "20"} key={tri ? "tri" : "run"} />
        </Field>
      </div>

      <fieldset>
        <legend className="heading text-[17px]">Votre niveau</legend>
        <div className="mt-2 grid gap-1.5 sm:grid-cols-3">
          {AUTO_LEVELS.map((value) => (
            <label key={value} className="relative">
              <input type="radio" name="level" value={value} checked={level === value} onChange={() => setLevel(value)} className="peer sr-only" />
              <span className={cn(chip, "flex-col gap-0.5 py-2")}>
                {LEVEL_LABELS[value]}
                <span className="text-[12px] font-normal opacity-80">{LEVEL_HINTS[value]}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset>
        <legend className="heading text-[17px]">Vos jours d’entraînement</legend>
        <p className="mt-0.5 text-[13px] text-muted">Trois jours au moins. Les séances difficiles ne tombent jamais deux jours de suite.</p>
        <div className="mt-2 grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {DAYS.map((label, day) => (
            <label key={label} className="relative">
              <input
                type="checkbox"
                name="days"
                value={day}
                checked={days.includes(day)}
                onChange={(event) => setDays((current) => (event.target.checked ? [...current, day].sort((a, b) => a - b) : current.filter((d) => d !== day)))}
                className="peer sr-only"
              />
              <span className={chip}>{label}</span>
            </label>
          ))}
        </div>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field label="Jour de la sortie longue" htmlFor="ap-long-day">
            <Select id="ap-long-day" name="longDay" value={longDay} onChange={(event) => setLongDay(Number(event.target.value))}>
              {DAYS.map((label, day) => (
                <option key={label} value={day} disabled={!days.includes(day)}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            label="Séances par semaine"
            htmlFor="ap-sessions"
            hint={tri ? "En triathlon, deux séances peuvent tomber le même jour (la natation d’abord)." : undefined}
          >
            <Select id="ap-sessions" name="sessionsPerWeek" value={perWeek} onChange={(event) => setSessions(Number(event.target.value))}>
              {Array.from({ length: max - min + 1 }, (_, i) => min + i).map((n) => (
                <option key={n} value={n}>
                  {n} séances
                </option>
              ))}
            </Select>
          </Field>
        </div>
        {days.length >= 3 && perWeek > maxFromDays ? (
          <p className="mt-2 text-[13px] text-muted">
            Avec {days.length} jours, le plan comptera {maxFromDays} séances par semaine.
          </p>
        ) : null}
      </fieldset>

      <ThresholdsNotice tri={tri} thresholds={thresholds} />

      <FormMessage state={state} />
      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingLabel="Calcul du plan…" disabled={days.length < 3 || !days.includes(longDay)}>
          Créer mon plan
        </SubmitButton>
        <p className="text-[13px] text-muted">Les séances déjà prévues dans votre calendrier restent en place.</p>
      </div>
    </form>
  );
}

function ThresholdsNotice({ tri, thresholds }: { tri: boolean; thresholds: { run: boolean; css: boolean; ftp: boolean } }) {
  const missing = [
    !thresholds.run ? "allure seuil en course à pied" : null,
    tri && !thresholds.css ? "CSS en natation" : null,
    tri && !thresholds.ftp ? "FTP à vélo" : null,
  ].filter(Boolean);
  if (!missing.length) {
    return <Notice>Vos allures et puissances seront calculées à partir des seuils de votre profil.</Notice>;
  }
  return (
    <Notice tone="warning">
      Il manque à votre profil : {missing.join(", ")}. Le plan démarre quand même : sans allure seuil ni CSS, les séances sont données à l’effort
      ressenti, et au niveau intermédiaire ou confirmé, un test en début de plan vous donne vos allures. Vous pouvez aussi{" "}
      <TextLink href="/athlete/profile#seuils">renseigner vos seuils</TextLink> avant de créer le plan.
    </Notice>
  );
}
