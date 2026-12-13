import { CalendarDays, Flag } from "lucide-react";
import Link from "next/link";
import { SportDot } from "@/components/sport";
import { Notice } from "@/components/ui/feedback";
import { Panel } from "@/components/ui/panel";
import { adaptationText, PHASE_LABELS, type AutoPlan, type AutoWeek } from "@/lib/autoplan/engine";
import { GOAL_LABELS, isTriGoal, raceLabel, type AutoPlanParams } from "@/lib/autoplan/goals";
import { formatMinutes } from "@/lib/autoplan/sessions";
import { calendarHref } from "@/lib/planning/calendar-query";
import { addDays, daysBetween, formatDayMonth, formatFullDate, formatWeekRange, formatWeekdayShort } from "@/lib/planning/dates";
import { cn } from "@/lib/utils";
import { CssTestForm, RecalculateButton, StopPlanForm, VmaTestForm } from "./plan-controls";

const dayHref = (date: string) => calendarHref("/athlete/calendar", { view: "day", date });

function WeekSessions({ week, today }: { week: AutoWeek; today: string }) {
  if (!week.sessions.length) return <p className="text-[14px] text-muted">Aucune séance cette semaine.</p>;
  return (
    <ul className="-my-1.5 divide-y divide-line">
      {week.sessions.map((s) => (
        <li key={s.slot}>
          <Link href={dayHref(s.date)} className={cn("group flex items-center gap-3 py-2", s.date < today && "opacity-60")}>
            <span className="w-12 shrink-0 text-[12px] font-semibold uppercase text-muted">
              {formatWeekdayShort(s.date)} {Number(s.date.slice(8))}
            </span>
            <SportDot sport={s.sport} />
            <span className="min-w-0 flex-1 truncate text-[14.5px] text-ink group-hover:underline group-hover:underline-offset-4">
              {s.title}
              {s.light ? <span className="ml-2 text-[12px] font-semibold text-warning">allégée</span> : null}
            </span>
            <span className="figure shrink-0 text-[14px] text-ink-soft">{s.race ? <Flag className="size-4" aria-label="Course" /> : formatMinutes(s.minutes)}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Note de la semaine dans le tableau : adaptation, sinon part du temps prévu réalisée. */
function weekText(week: AutoWeek): string {
  return weekNote(week) ?? (week.completion !== null ? `Fait : ${Math.round(week.completion * 100)} % du temps prévu.` : "");
}

function weekNote(week: AutoWeek): string | null {
  if (week.adaptation) return adaptationText(week.adaptation);
  if (week.skipped) return `${week.skipped} séance${week.skipped > 1 ? "s" : ""} retirée${week.skipped > 1 ? "s" : ""} : jour${week.skipped > 1 ? "s" : ""} indisponible${week.skipped > 1 ? "s" : ""}.`;
  return null;
}

/** Plan en cours : où en est l’athlète, ce qui s’adapte, la suite semaine par semaine. */
export function PlanOverview({
  planId,
  params,
  built,
  today,
  thresholds,
}: {
  planId: string;
  params: AutoPlanParams;
  built: AutoPlan;
  today: string;
  thresholds: { run: boolean; css: boolean };
}) {
  const tri = isTriGoal(params.goal);
  const index = built.weeks.findIndex((w) => w.monday <= today && today <= addDays(w.monday, 6));
  const current = index >= 0 ? built.weeks[index] : null;
  const next = index >= 0 ? built.weeks[index + 1] : today < built.weeks[0]?.monday ? built.weeks[0] : undefined;
  const daysLeft = daysBetween(today, params.raceDate);
  const finished = daysLeft < 0;

  return (
    <div className="space-y-6">
      <section className="rounded-[18px] bg-night p-5 text-night-ink sm:p-6">
        {raceLabel(params) !== GOAL_LABELS[params.goal] ? <p className="text-[13px] font-semibold text-night-muted">{GOAL_LABELS[params.goal]}</p> : null}
        <h2 className="display mt-1 text-[30px] sm:text-[36px]">{raceLabel(params)}</h2>
        <p className="mt-1 text-[15px] text-night-muted first-letter:uppercase">{formatFullDate(params.raceDate)}</p>
        <dl className="mt-5 grid grid-cols-2 gap-4 sm:grid-cols-3">
          <div>
            <dt className="text-[12px] font-semibold text-night-muted">{finished ? "Course" : "Jour J"}</dt>
            <dd className="figure text-[26px] leading-tight">{finished ? "passée" : daysLeft === 0 ? "aujourd’hui" : `dans ${daysLeft} j`}</dd>
          </div>
          <div>
            <dt className="text-[12px] font-semibold text-night-muted">Semaine</dt>
            <dd className="figure text-[26px] leading-tight">{current ? `${index + 1} sur ${built.weeks.length}` : "—"}</dd>
          </div>
          <div className="col-span-2 sm:col-span-1">
            <dt className="text-[12px] font-semibold text-night-muted">Phase</dt>
            <dd className="text-[20px] font-semibold leading-tight">
              {current ? `${PHASE_LABELS[current.phase]}${current.recovery ? ", récupération" : ""}` : today < params.startDate ? `Début le ${formatDayMonth(params.startDate)}` : "—"}
            </dd>
          </div>
        </dl>
      </section>

      {finished ? <Notice tone="success">Votre course est passée : bravo pour cette préparation. Arrêtez ce plan pour en créer un nouveau.</Notice> : null}
      {built.warnings.map((w) => (
        <Notice key={w} tone="warning">
          {w}
        </Notice>
      ))}

      <div className="grid gap-6 lg:grid-cols-2">
        {current ? (
          <Panel
            title="Cette semaine"
            description={`${formatWeekRange(current.monday)} · ${current.minutes ? formatMinutes(current.minutes) : "—"} prévues`}
            actions={
              <Link href={calendarHref("/athlete/calendar", { view: "week", date: today })} className="text-[13px] font-semibold text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink">
                Calendrier
              </Link>
            }
          >
            {weekNote(current) ? <p className="mb-3 text-[13.5px] font-medium text-ink">{weekNote(current)}</p> : null}
            <WeekSessions week={current} today={today} />
          </Panel>
        ) : null}
        {next ? (
          <Panel title={index >= 0 ? "Semaine prochaine" : "Première semaine"} description={`${formatWeekRange(next.monday)} · ${next.minutes ? formatMinutes(next.minutes) : "—"} prévues`}>
            {weekNote(next) ? <p className="mb-3 text-[13.5px] font-medium text-ink">{weekNote(next)}</p> : null}
            <WeekSessions week={next} today={today} />
          </Panel>
        ) : null}
      </div>

      <Panel title="Comment votre plan s’adapte" description="Chaque semaine se règle sur la précédente, à partir de ce que vous déclarez après vos séances.">
        <ul className="list-disc space-y-1.5 pl-5 text-[14px] leading-snug text-ink-soft">
          <li>Après chaque séance, indiquez si elle est faite et votre effort ressenti (RPE) : c’est ce qui guide le plan.</li>
          <li>Séances jugées trop dures, ou blessure ou maladie notée dans votre calendrier : la semaine suivante est allégée (de 10 à 20 %) et les séances de qualité deviennent plus faciles.</li>
          <li>Moins de 80 % du temps prévu fait, ou plusieurs séances manquées : on ne rattrape pas, on reprend en douceur.</li>
          <li>Séances de qualité jugées trop faciles : la semaine suivante est renforcée de 5 %.</li>
          <li>Jour noté « indisponible » dans votre calendrier : pas de séance ce jour-là.</li>
          <li>Une séance que vous (ou votre coach) modifiez, déplacez ou supprimez n’est plus jamais touchée par le plan.</li>
          <li>Les activités Strava ne sont pas utilisées pour adapter le plan (règles de Strava) ; celles reçues de votre montre par intervals.icu ou importées en FIT le sont.</li>
        </ul>
      </Panel>

      {!finished ? (
        <Panel
          title="Résultats de test"
          description={
            thresholds.run && (!tri || thresholds.css)
              ? "Après un test prévu dans le plan, enregistrez votre résultat : vos allures sont recalculées."
              : "Votre profil n’a pas encore toutes vos allures : enregistrez ici le résultat du test prévu dans le plan."
          }
        >
          <div className={cn("grid gap-6", tri && "lg:grid-cols-2")}>
            <div>
              <h3 className="mb-2 text-[14px] font-semibold text-ink">Test VMA (6 minutes)</h3>
              <VmaTestForm />
            </div>
            {tri ? (
              <div>
                <h3 className="mb-2 text-[14px] font-semibold text-ink">Test de natation (400 m + 200 m)</h3>
                <CssTestForm />
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      <Panel title="Toutes les semaines" description={`${built.weeks.length} semaines, ${built.sessionsPerWeek} séances par semaine, ${formatMinutes(built.peakMinutes)} au plus fort.`}>
        <div className="-mx-4 sm:mx-0">
          <table className="w-full text-[14px]">
            <caption className="sr-only">Semaines du plan : dates, phase, volume prévu et adaptation</caption>
            <thead>
              <tr className="border-b border-line text-left text-[12px] text-muted">
                <th scope="col" className="py-2 pl-4 pr-2 font-semibold sm:pl-0">
                  Semaine
                </th>
                <th scope="col" className="px-2 py-2 font-semibold">
                  Phase
                </th>
                <th scope="col" className="px-2 py-2 text-right font-semibold">
                  Prévu
                </th>
                <th scope="col" className="hidden py-2 pl-2 pr-4 font-semibold sm:table-cell sm:pr-0">
                  Adaptation
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {built.weeks.map((week) => (
                <tr key={week.index} className={cn(week.index === index && "bg-surface-2")} aria-current={week.index === index ? "true" : undefined}>
                  <td className="py-2 pl-4 pr-2 align-top sm:whitespace-nowrap sm:pl-0">
                    <Link href={calendarHref("/athlete/calendar", { view: "week", date: week.monday })} className="hover:underline hover:underline-offset-4">
                      <span className="figure">{week.index + 1}</span> <span className="text-muted">· {formatWeekRange(week.monday)}</span>
                    </Link>
                  </td>
                  <td className="px-2 py-2 align-top">
                    {PHASE_LABELS[week.phase]}
                    {week.recovery ? <span className="text-muted"> · récup.</span> : null}
                    {/* Sur téléphone, l'adaptation passe sous la phase. */}
                    {weekText(week) ? <span className="mt-0.5 block text-[12.5px] leading-snug text-ink-soft sm:hidden">{weekText(week)}</span> : null}
                  </td>
                  <td className="figure whitespace-nowrap py-2 pl-2 pr-4 text-right align-top sm:pr-2">
                    {week.phase === "race" ? <Flag className="ml-auto size-4" aria-label="Course" /> : formatMinutes(week.minutes)}
                  </td>
                  <td className="hidden py-2 pl-2 pr-4 text-[13px] text-ink-soft sm:table-cell sm:pr-0">{weekText(week)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Gérer le plan">
        <div className="flex flex-wrap items-start gap-6">
          <RecalculateButton />
          <StopPlanForm planId={planId} />
        </div>
        <p className="mt-3 flex items-center gap-1.5 text-[13px] text-muted">
          <CalendarDays className="size-4" aria-hidden />
          Le plan se met à jour tout seul quand vous ouvrez TriCoach après avoir donné vos retours.
        </p>
      </Panel>
    </div>
  );
}
