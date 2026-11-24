import { expect, test } from "@playwright/test";

// Compte opérateur créé par prisma/seed.ts (développement uniquement).
const WORKER = { email: "worker@chart.test", password: "Chart-Worker-2026!" };

test("back office : l'équipe retrouve une maquette enregistrée par un client et ses fichiers", async ({ page, browser }) => {
  // 1. Un client (navigateur séparé, sans compte) enregistre une maquette.
  const client = await browser.newContext();
  const cp = await client.newPage();
  await cp.goto("/produit/carte-de-visite");
  await cp.getByRole("button", { name: "Ajouter un texte" }).click();
  await cp.getByRole("textbox", { name: "Texte", exact: true }).fill("Boutique Awa");
  await cp.getByRole("button", { name: "Sauvegarder", exact: true }).locator("visible=true").first().click();
  const refLocator = cp.getByText(/^MQ-[A-Z0-9]{8}$/).locator("visible=true").first();
  await expect(refLocator).toBeVisible({ timeout: 30_000 });
  const reference = (await refLocator.textContent())!.trim();
  await client.close();

  // 2. L'équipe se connecte et la retrouve dans « Maquettes clients ».
  await page.goto("/connexion");
  await page.getByLabel("Email").fill(WORKER.email);
  await page.getByLabel("Mot de passe").fill(WORKER.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });

  await page.goto(`/admin/maquettes?q=${reference}`);
  await page.getByRole("link", { name: new RegExp(reference) }).click();
  await expect(page.getByRole("heading", { name: reference })).toBeVisible();
  await expect(page.getByText("« Boutique Awa »", { exact: false })).toBeVisible();
  await expect(page.getByLabel("Statut")).toHaveValue("DRAFT");
});
