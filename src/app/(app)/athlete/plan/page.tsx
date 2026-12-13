import type { Metadata } from "next";
import { Suspense } from "react";
import { AutoPlanForm, type AutoPlanFormDefaults } from "@/components/autoplan/auto-plan-form";
import { AutoPlanSync, StopPlanForm } from "@/components/autoplan/plan-controls";
import { PlanOverview } from "@/components/autoplan/plan-overview";
import { PageContainer } from "@/components/layout/page";
import { Notice, SectionSkeleton } from "@/components/ui/feedback";
import { PageHeader } from "@/components/ui/panel";
import { getProfile, requireSession } from "@/lib/auth/dal";
import { buildAutoPlan } from "@/lib/autoplan/engine";
import { getActiveAutoPlan, getPlanInputs } from "@/lib/data/auto-plan";
import { getEvents, getThresholds } from "@/lib/data/athlete";
import { addDays } from "@/lib/planning/dates";
import { SCHEMA_PENDING_MESSAGE } from "@/lib/supabase/schema";
import { currentThresholds, toAthleteThresholds } from "@/lib/thresholds";
import { todayIn } from "@/lib/time";

export const metadata: Metadata = { title: "Plan automatique" };

export default function AutoPlanPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Plan automatique"
        description="Un plan complet jusqu’à votre course, en course à pied, en trail ou en triathlon. Ses séances arrivent dans votre calendrier et sur votre montre, puis s’adaptent chaque semaine à vos retours."
      />
      <Suspense fallback={<SectionSkeleton />}>
        <AutoPlanContent />
      </Suspense>
    </PageContainer>
  );
}

const EVENT_GOALS: Record<string, AutoPlanFormDefaults["goal"]> = { triathlon: "tri-m", run: "10k" };

async function AutoPlanContent() {
  const [{ supabase, userId }, profile] = await Promise.all([requireSession("/athlete/plan"), getProfile()]);
  const today = await todayIn(profile.timezone);
  const plan = await getActiveAutoPlan(supabase, userId);
  if (plan === "schema_pending") return <Notice tone="warning">{SCHEMA_PENDING_MESSAGE}</Notice>;

  if (!plan) {
    const [events, thresholdRows] = await Promise.all([getEvents(supabase, userId), getThresholds(supabase, userId)]);
    const current = toAthleteThresholds(currentThresholds(thresholdRows, today));
    // Compétition à venir (au moins deux semaines) : la plus importante, puis la plus proche.
    const target = events
      .filter((e) => e.event_date >= addDays(today, 14))
      .sort((a, b) => a.priority.localeCompare(b.priority) || a.event_date.localeCompare(b.event_date))[0];
    return (
      <AutoPlanForm
        today={today}
        defaults={{
          raceName: target?.name ?? "",
          raceDate: target?.event_date ?? addDays(today, 84),
          goal: (target && EVENT_GOALS[target.sport]) ?? "10k",
        }}
        thresholds={{ run: Boolean(current.run?.thresholdPaceSPerKm), css: Boolean(current.swim?.cssSPer100m), ftp: Boolean(current.bike?.ftpW) }}
      />
    );
  }

  if (!plan.params) {
    return (
      <div className="space-y-4">
        <Notice tone="error">Ce plan ne peut plus être lu par cette version de TriCoach. Arrêtez-le pour en créer un nouveau : vos séances déjà faites restent.</Notice>
        <StopPlanForm planId={plan.id} />
      </div>
    );
  }

  const inputs = await getPlanInputs(supabase, userId, plan, today);
  const built = buildAutoPlan({ params: plan.params, thresholds: inputs.thresholds, feedback: inputs.feedback });
  return (
    <>
      <AutoPlanSync />
      <PlanOverview
        planId={plan.id}
        params={plan.params}
        built={built}
        today={today}
        thresholds={{ run: Boolean(inputs.thresholds.run?.thresholdPaceSPerKm), css: Boolean(inputs.thresholds.swim?.cssSPer100m) }}
      />
    </>
  );
}
