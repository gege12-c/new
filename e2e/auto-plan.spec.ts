import { randomUUID } from "node:crypto";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Browser } from "@playwright/test";
import { addDays, isoDay } from "./fixtures";
import { PASSWORD } from "./global-setup";

/** Un athlète neuf (sans coach ni séance), inscrit par l'API Supabase puis connecté par le formulaire. */
async function freshAthlete(browser: Browser, viewport?: { width: number; height: number }, colorScheme: "light" | "dark" = "light") {
  const api = process.env.NEXT_PUBLIC_SUPABASE_URL!;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
  const email = `plan-${randomUUID().slice(0, 8)}@e2e.local`;
  const response = await fetch(`${api}/auth/v1/signup`, {
    method: "POST",
    headers: { apikey: key, authorization: `Bearer ${key}`, "content-type": "application/json" },
    body: JSON.stringify({ email, password: PASSWORD, data: { display_name: "Ami E2E", is_coach: false, timezone: "Europe/Paris" } }),
  });
  expect(response.ok).toBe(true);
  const context = await browser.newContext({ ...(viewport ? { viewport } : {}), colorScheme });
  const page = await context.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Mot de passe").fill(PASSWORD);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).not.toHaveURL(/\/login/);
  return page;
}

test("un athlète crée son plan automatique : séances au calendrier, adaptation, arrêt", async ({ browser }) => {
  const page = await freshAthlete(browser);
  const today = isoDay(0);
  const race = addDays(today, 70);

  // Depuis l'accueil, « Bien démarrer » mène au plan automatique.
  await page.goto("/athlete");
  await page.getByRole("link", { name: /Planifier vos premières séances/ }).click();
  await expect(page).toHaveURL(/\/athlete\/plan$/);

  await page.getByText("10 km", { exact: true }).click();
  await page.getByLabel("Date de la course").fill(race);
  await page.getByLabel("Nom de la course").fill("10 km de Rodez");
  await page.getByLabel("Début du plan").fill(addDays(today, 1));
  await page.getByLabel(/Volume actuel/).fill("25");
  await page.getByRole("button", { name: "Créer mon plan" }).click();

  // Le plan en cours remplace le formulaire.
  await expect(page.getByRole("heading", { name: "10 km de Rodez" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByRole("heading", { name: "Toutes les semaines" })).toBeVisible();
  await expect(page.getByText("Comment votre plan s’adapte")).toBeVisible();
  const weeks = page.getByRole("table", { name: /Semaines du plan/ }).locator("tbody tr");
  await expect(weeks).toHaveCount(await weeks.count());
  expect(await weeks.count()).toBeGreaterThanOrEqual(10);
  await page.screenshot({ path: "test-results/auto-plan-overview.png", fullPage: true });

  // Les séances sont au calendrier (vue agenda), et la compétition aussi.
  await page.goto(`/athlete/calendar?view=agenda&date=${addDays(today, 1)}`);
  await expect(page.getByText(/Footing|Sortie longue|VMA|Fartlek|Test VMA/).first()).toBeVisible();
  await page.goto("/athlete");
  await expect(page.getByText("10 km de Rodez").first()).toBeVisible();
  await expect(page.getByRole("link", { name: /Plan automatique : 10 km de Rodez/ })).toBeVisible();

  // Recalcul à la demande : rien à changer sans retour.
  await page.goto("/athlete/plan");
  await page.getByRole("button", { name: "Recalculer maintenant" }).click();
  await expect(page.getByText(/déjà à jour/)).toBeVisible();

  // Arrêt : les séances à venir, intactes, quittent le calendrier.
  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Arrêter le plan" }).click();
  await expect(page.getByRole("button", { name: "Créer mon plan" })).toBeVisible({ timeout: 20_000 });
  await page.goto(`/athlete/calendar?view=agenda&date=${addDays(today, 1)}`);
  await expect(page.getByText(/Footing|Sortie longue|Fartlek|Test VMA/)).toHaveCount(0);
});

test("formulaire et plan lisibles sur téléphone", async ({ browser }) => {
  const page = await freshAthlete(browser, { width: 390, height: 844 });
  await page.goto("/athlete/plan");
  await page.screenshot({ path: "test-results/auto-plan-form-mobile.png", fullPage: true });
  await page.getByText("Triathlon M", { exact: true }).click();
  await page.getByLabel("Date de la course").fill(addDays(isoDay(0), 98));
  await page.getByRole("button", { name: "Créer mon plan" }).click();
  await expect(page.getByRole("heading", { name: "Toutes les semaines" })).toBeVisible({ timeout: 20_000 });
  await page.screenshot({ path: "test-results/auto-plan-overview-mobile.png", fullPage: true });
  // Pas de défilement horizontal de la page.
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});

test("une séance déclarée trop dure allège la semaine suivante, écrite au calendrier sans rien demander", async ({ browser }) => {
  const page = await freshAthlete(browser);
  const today = isoDay(0);
  const weekday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 6) % 7;
  // Trois jours dont aujourd'hui, trois séances : une séance aujourd'hui, quel que soit le jour.
  const days = [weekday, (weekday + 2) % 7, (weekday + 4) % 7];

  await page.goto("/athlete/plan");
  await page.getByText("10 km", { exact: true }).click();
  await page.getByLabel("Date de la course").fill(addDays(today, 63));
  // Débutant à 20 km par semaine : ni test VMA ni course-marche, une séance ordinaire aujourd'hui.
  await page.locator("label").filter({ hasText: /^Débutant/ }).click();
  await page.getByLabel(/Volume actuel/).fill("20");
  for (let day = 0; day < 7; day++) {
    const box = page.locator(`input[name="days"][value="${day}"]`);
    if ((await box.isChecked()) !== days.includes(day)) await page.locator("label", { has: box }).click();
  }
  await page.getByLabel("Jour de la sortie longue").selectOption(String(days[2]));
  await page.getByLabel("Séances par semaine").selectOption("3");
  await page.getByRole("button", { name: "Créer mon plan" }).click();
  await expect(page.getByRole("heading", { name: "Toutes les semaines" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText(/Semaine allégée/)).toHaveCount(0);

  // Retour de l'athlète sur la séance du jour : faite, effort 10 sur 10.
  await page.goto(`/athlete/calendar?view=day&date=${today}`);
  await page.locator('a[href*="session="]').first().click();
  const panel = page.locator("aside[data-panel]");
  await panel.locator("label").filter({ hasText: /^Faite$/ }).click();
  await panel.locator("label").filter({ hasText: /^10$/ }).click();
  await panel.getByRole("button", { name: "Enregistrer" }).click();
  await expect(panel.getByRole("button", { name: "Mettre à jour" })).toBeVisible();

  // Le plan l'a lu : semaine suivante allégée, déjà écrite au calendrier à l'ouverture de la page.
  await page.goto("/athlete/plan");
  await expect(page.getByText("Semaine allégée de 10 % : une séance jugée trop dure.").first()).toBeVisible();
  await page.getByRole("button", { name: "Recalculer maintenant" }).click();
  await expect(page.getByText(/déjà à jour/)).toBeVisible();
  await page.screenshot({ path: "test-results/auto-plan-adapted.png", fullPage: true });
});

for (const colorScheme of ["light", "dark"] as const) {
  test(`plan en cours accessible, thème ${colorScheme === "light" ? "clair" : "sombre"}`, async ({ browser }) => {
    const page = await freshAthlete(browser, { width: 390, height: 844 }, colorScheme);
    await page.goto("/athlete/plan");
    await page.getByText("Semi-marathon", { exact: true }).click();
    await page.getByLabel("Date de la course").fill(addDays(isoDay(0), 84));
    await page.getByRole("button", { name: "Créer mon plan" }).click();
    await expect(page.getByRole("heading", { name: "Toutes les semaines" })).toBeVisible({ timeout: 20_000 });
    await page.waitForLoadState("networkidle");
    const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
    const problems = results.violations.map((v) => `${v.id} (${v.impact}) : ${v.help} — ${v.nodes.slice(0, 3).map((n) => n.target.join(" ")).join(" | ")}`);
    expect(problems, problems.join("\n")).toEqual([]);
  });
}
