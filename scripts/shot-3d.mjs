// Capture de l'aperçu 3D d'un produit (usage : node scripts/shot-3d.mjs <url> <fichier.png>)
import { chromium } from "@playwright/test";

const [url = "http://localhost:3000/produit/mug-ceramique", out = "shot.png"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined, args: ["--use-angle=d3d11"] });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(url);
if (process.argv.includes("--texte")) {
  await page.getByTestId("zone-editor").waitFor({ timeout: 180_000 });
  await page.waitForTimeout(3000);
  await page.getByRole("button", { name: "Ajouter un texte" }).locator("visible=true").first().click();
  await page.getByRole("textbox", { name: "Texte", exact: true }).fill("MAQUETTE 3D");
}
await page.getByRole("button", { name: "Aperçu 3D" }).locator("visible=true").first().click().catch(() => {});
await page.waitForTimeout(8000);
const canvas = page.locator("canvas").locator("visible=true").last();
await canvas.screenshot({ path: out });
console.log(errors.length ? `Erreurs : ${errors.join(" | ").slice(0, 600)}` : "aucune erreur");
await browser.close();
