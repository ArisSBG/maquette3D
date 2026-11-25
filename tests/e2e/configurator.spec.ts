import { expect, test } from "@playwright/test";

test("configurateur : un texte ajouté au gabarit est compté sur la zone, sans prix affiché", async ({ page }) => {
  await page.goto("/produit/t-shirt-col-rond");
  await expect(page.getByTestId("zone-editor")).toBeVisible();
  // Prix désactivés pour le moment (FEATURES.pricing)
  await expect(page.getByText("Prix indicatif")).toHaveCount(0);

  await page.getByRole("button", { name: "Ajouter un texte" }).click();
  await expect(page.getByText("Élément sélectionné")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Texte", exact: true })).toHaveValue("Votre texte");

  // Annuler retire le texte
  await page.getByRole("button", { name: "Annuler (Ctrl+Z)" }).locator("visible=true").first().click();
  await expect(page.getByText(/Rien sur « Patron »/)).toBeVisible();
});

test("configurateur : une seule scène WebGL sur la page", async ({ page }) => {
  await page.goto("/produit/mug-ceramique");
  await expect(page.locator("[data-viewer-state=ready]")).toBeVisible({ timeout: 30_000 });
  expect(await page.locator("canvas[data-engine]").count()).toBe(1);
});

test("maquette : enregistrement, référence MQ- et lien partagé rechargeable", async ({ page }) => {
  await page.goto("/produit/carte-de-visite");
  await page.getByRole("button", { name: "Ajouter un texte" }).click();
  await page.getByRole("textbox", { name: "Texte", exact: true }).fill("Awa Sawadogo");

  await page.getByRole("button", { name: "Sauvegarder", exact: true }).locator("visible=true").first().click();
  const reference = page.getByText(/^MQ-[A-Z0-9]{8}$/).locator("visible=true").first();
  await expect(reference).toBeVisible({ timeout: 20_000 });
  const ref = await reference.textContent();
  const link = await page.getByRole("textbox", { name: "Lien de la maquette" }).locator("visible=true").first().inputValue();
  expect(link).toMatch(/\/m\/[A-Za-z0-9_-]{20,}$/);

  await page.goto(new URL(link).pathname);
  await expect(page.getByRole("heading", { name: `Maquette ${ref}` })).toBeVisible();
  await expect(page.getByRole("button", { name: /Awa Sawadogo/ })).toBeVisible();
});
