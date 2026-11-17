import { expect, test } from "@playwright/test";

test("configurateur : un texte ajouté au gabarit est compté sur la zone et le prix s'affiche", async ({ page }) => {
  await page.goto("/produit/t-shirt-col-rond");
  await expect(page.getByTestId("zone-editor")).toBeVisible();
  await expect(page.getByText("Prix indicatif").locator("visible=true").first()).toBeVisible();

  await page.getByRole("button", { name: "Ajouter un texte" }).click();
  await expect(page.getByRole("tab", { name: /Devant\s*1/ })).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Texte", exact: true })).toHaveValue("Votre texte");

  // Annuler retire le texte
  await page.getByRole("button", { name: "Annuler" }).locator("visible=true").first().click();
  await expect(page.getByText(/Rien sur « Devant »/)).toBeVisible();
});

test("configurateur : une seule scène WebGL sur la page", async ({ page }) => {
  await page.goto("/produit/mug-ceramique");
  await expect(page.locator("[data-viewer-state=ready]")).toBeVisible({ timeout: 30_000 });
  expect(await page.locator("canvas[data-engine]").count()).toBe(1);
});
