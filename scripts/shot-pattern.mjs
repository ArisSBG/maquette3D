// Capture du gabarit 2D (patron) d'un produit, avec un texte posé sur la pièce principale.
// Usage : node scripts/shot-pattern.mjs <url> <fichier.png>
import { chromium } from "@playwright/test";

const [url, out = "pattern.png"] = process.argv.slice(2);
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
const t0 = Date.now();
await page.goto(url);
await page.getByTestId("zone-editor").waitFor({ timeout: 180_000 });
await page.waitForTimeout(6000);
await page.getByRole("button", { name: "Ajouter un texte" }).locator("visible=true").first().click();
await page.waitForTimeout(1500);
await page.getByTestId("zone-editor").screenshot({ path: out });
console.log(`${url} : ${Date.now() - t0} ms${errors.length ? ` — erreurs : ${errors.join(" | ").slice(0, 400)}` : ""}`);
await browser.close();
