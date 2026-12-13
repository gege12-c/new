"use client";

import { RefreshCw } from "lucide-react";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { recordCssTest, recordVmaTest, stopAutoPlan, syncAutoPlan, type SyncResult } from "@/app/(app)/auto-plan-actions";
import { Button } from "@/components/ui/button";
import { ConfirmSubmit } from "@/components/ui/confirm-submit";
import { FormMessage, Notice } from "@/components/ui/feedback";
import { Field, Input } from "@/components/ui/field";
import { SubmitButton } from "@/components/ui/submit-button";
import { idle } from "@/lib/action-state";

/**
 * Met le plan automatique à jour à l’ouverture de la page : rien ne se passe si aucun retour n’a
 * changé depuis le dernier calcul ; sinon les séances à venir concernées sont réécrites.
 */
export function AutoPlanSync() {
  const [, startTransition] = useTransition();
  const started = useRef(false);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    startTransition(async () => {
      await syncAutoPlan().catch(() => undefined);
    });
  }, []);
  return null;
}

function syncMessage(result: SyncResult): { tone: "success" | "error" | "info"; text: string } {
  if (result.status === "error") return { tone: "error", text: result.message };
  if (result.status === "synced") {
    const changed = result.inserted + result.replaced + result.removed;
    const kept = result.kept ? ` ${result.kept} séance${result.kept > 1 ? "s" : ""} modifiée${result.kept > 1 ? "s" : ""} ou supprimée${result.kept > 1 ? "s" : ""} par vous ou votre coach restent telles quelles.` : "";
    return changed
      ? { tone: "success", text: `Plan recalculé : ${changed} séance${changed > 1 ? "s" : ""} à venir mise${changed > 1 ? "s" : ""} à jour.${kept}` }
      : { tone: "info", text: `Plan recalculé : vos séances à venir sont déjà à jour.${kept}` };
  }
  if (result.status === "finished") return { tone: "info", text: "La course est passée : le plan est terminé." };
  return { tone: "info", text: "Vos séances à venir sont déjà à jour." };
}

export function RecalculateButton() {
  const [pending, startTransition] = useTransition();
  const [message, setMessage] = useState<ReturnType<typeof syncMessage> | null>(null);
  return (
    <div className="space-y-2">
      <Button
        variant="secondary"
        size="sm"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            setMessage(null);
            setMessage(syncMessage(await syncAutoPlan({ force: true })));
          })
        }
      >
        <RefreshCw className={pending ? "animate-spin" : undefined} aria-hidden />
        {pending ? "Recalcul…" : "Recalculer maintenant"}
      </Button>
      {message ? <Notice tone={message.tone}>{message.text}</Notice> : null}
    </div>
  );
}

export function StopPlanForm({ planId }: { planId: string }) {
  const [state, action] = useActionState(stopAutoPlan, idle);
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="planId" value={planId} />
      <ConfirmSubmit
        variant="danger"
        size="sm"
        confirmMessage="Arrêter le plan ? Ses séances à venir que personne n’a modifiées seront retirées de votre calendrier. Les autres restent."
      >
        Arrêter le plan
      </ConfirmSubmit>
      <FormMessage state={state} />
    </form>
  );
}

export function VmaTestForm() {
  const [state, action] = useActionState(recordVmaTest, idle);
  return (
    <form action={action} className="space-y-3">
      <Field label="Distance parcourue en 6 minutes (m)" htmlFor="test-vma" hint="Votre allure seuil sera enregistrée dans votre profil, à la date du jour.">
        <Input id="test-vma" name="distance" inputMode="numeric" required placeholder="1450" className="max-w-40" />
      </Field>
      <FormMessage state={state} />
      <SubmitButton size="sm" variant="secondary">
        Enregistrer le test VMA
      </SubmitButton>
    </form>
  );
}

export function CssTestForm() {
  const [state, action] = useActionState(recordCssTest, idle);
  return (
    <form action={action} className="space-y-3">
      <div className="grid max-w-md grid-cols-2 gap-3">
        <Field label="Temps du 400 m" htmlFor="test-400">
          <Input id="test-400" name="t400" inputMode="numeric" required placeholder="7:20" />
        </Field>
        <Field label="Temps du 200 m" htmlFor="test-200">
          <Input id="test-200" name="t200" inputMode="numeric" required placeholder="3:25" />
        </Field>
      </div>
      <p className="text-[13px] text-muted">Votre CSS sera enregistrée dans votre profil, à la date du jour.</p>
      <FormMessage state={state} />
      <SubmitButton size="sm" variant="secondary">
        Enregistrer le test de natation
      </SubmitButton>
    </form>
  );
}
