import { expect, test } from "@playwright/test";

// PNG 1×1 valide (aucun fichier de test à maintenir).
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");

// Compte gérant créé par prisma/seed.ts (développement uniquement).
const OWNER = { email: "owner@chart.test", password: "Chart-Owner-2026!" };

test("back office : créer une catégorie, y ranger un produit avec sa photo, filtrer la liste", async ({ page }) => {
  const stamp = Date.now().toString(36);
  const catName = `Emballages ${stamp}`;
  const productName = `Boîte kraft ${stamp}`;

  await page.goto("/connexion");
  await page.getByLabel("Email").fill(OWNER.email);
  await page.getByLabel("Mot de passe").fill(OWNER.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });

  // 1. Page Catégories : création
  await page.goto("/admin/categories");
  await page.getByLabel("Nouvelle catégorie").fill(catName);
  await page.getByLabel("Description (facultatif)").fill("Boîtes et sacs personnalisés");
  await page.getByRole("button", { name: "Créer la catégorie" }).click();
  const row = page.getByRole("listitem").filter({ hasText: catName });
  await expect(row).toBeVisible();
  await expect(row.getByText("0 produit")).toBeVisible();

  // 2. Nouveau produit : création express d'une 2e catégorie depuis la fiche, puis retour à la 1re
  await page.goto("/admin/produits/nouveau");
  await page.getByLabel("Nom du produit").fill(productName);
  await page.getByRole("button", { name: "Nouvelle catégorie" }).click();
  await page.getByLabel("Nom de la nouvelle catégorie").fill(`Sacs ${stamp}`);
  await page.getByRole("button", { name: "Créer", exact: true }).click();
  await expect(page.locator("select#categoryId")).toHaveValue(/.+/);
  await page.locator("select#categoryId").selectOption({ label: catName });
  await page.getByLabel("Prix de base (FCFA)").fill("1500");
  await page.getByRole("button", { name: "Créer et continuer" }).click();
  await expect(page).toHaveURL(/onglet=modele/, { timeout: 30_000 });

  // 3. Photo du catalogue
  await page.getByRole("link", { name: "Informations" }).click();
  await page.getByTestId("product-image-input").setInputFiles({ name: "boite.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByAltText("Photo du produit")).toBeVisible({ timeout: 30_000 });

  // 4. Filtre par catégorie dans la liste des produits
  await page.goto("/admin/categories");
  await page.getByRole("listitem").filter({ hasText: catName }).getByRole("link", { name: "1 produit" }).click();
  await expect(page.getByRole("link", { name: productName })).toBeVisible();

  // 5. Catégorie non vide : suppression impossible ; la vide se supprime
  await page.goto("/admin/categories");
  await expect(page.getByRole("button", { name: `Supprimer ${catName}` })).toBeDisabled();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: `Supprimer Sacs ${stamp}` }).click();
  await expect(page.getByRole("listitem").filter({ hasText: `Sacs ${stamp}` })).toHaveCount(0);
});
