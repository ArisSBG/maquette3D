import { expect, test, type Page } from "@playwright/test";

// Comptes créés par prisma/seed.ts (développement uniquement).
const WORKER = { email: "worker@chart.test", password: "Chart-Worker-2026!" };
const OWNER = { email: "owner@chart.test", password: "Chart-Owner-2026!" };

async function login(page: Page, creds: { email: string; password: string }) {
  await page.goto("/connexion");
  await page.getByLabel("Email").fill(creds.email);
  await page.getByLabel("Mot de passe").fill(creds.password);
  await page.getByRole("button", { name: "Se connecter" }).click();
  // bcrypt + première compilation de /admin en dev : plus de 5 s possibles
  await expect(page).toHaveURL(/\/admin$/, { timeout: 30_000 });
}

test("l'accueil affiche le catalogue publié", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Catalogue" })).toBeVisible();
  await expect(page.getByText("T-shirt col rond")).toBeVisible();
});

test("/admin redirige vers la connexion sans session", async ({ page }) => {
  await page.goto("/admin");
  await expect(page).toHaveURL(/\/connexion\?callbackUrl=%2Fadmin/);
});

test("mauvais mot de passe : message d'erreur", async ({ page }) => {
  await page.goto("/connexion");
  await page.getByLabel("Email").fill(WORKER.email);
  await page.getByLabel("Mot de passe").fill("mauvais");
  await page.getByRole("button", { name: "Se connecter" }).click();
  await expect(page.getByText("Email ou mot de passe incorrect.")).toBeVisible({ timeout: 15_000 });
});

test("un worker voit le tableau de bord sans les sections réservées", async ({ page }) => {
  await login(page, WORKER);
  await expect(page.getByRole("heading", { name: /Bonjour/ })).toBeVisible();
  await expect(page.getByText("Dernières maquettes")).toBeVisible();
  const nav = page.getByRole("navigation", { name: "Back office" }).locator("visible=true");
  await expect(nav.getByText("Produits 3D")).toHaveCount(0);
  await expect(nav.getByText("Utilisateurs")).toHaveCount(0);
});

test("un owner voit toutes les sections", async ({ page }) => {
  await login(page, OWNER);
  const nav = page.getByRole("navigation", { name: "Back office" }).locator("visible=true");
  await expect(nav.getByText("Produits 3D")).toBeVisible();
  await expect(nav.getByText("Utilisateurs")).toBeVisible();
});

test("les pages portent une CSP avec nonce", async ({ page }) => {
  const res = await page.goto("/");
  const csp = res?.headers()["content-security-policy"] ?? "";
  expect(csp).toContain("'wasm-unsafe-eval'");
  expect(csp).toMatch(/'nonce-[A-Za-z0-9+/=]+'/);
});
