// Profil CPU (usage : node scripts/perf-profile.mjs <url>) : fonctions les plus coûteuses
// pendant le chargement du configurateur puis pendant 10 déplacements au clavier.
import { chromium, devices } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3000/produit/t-shirt-col-rond";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const mobile = process.argv.includes("--mobile");
const page = await (await browser.newContext(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 900 } })).newPage();
const cdp = await page.context().newCDPSession(page);
if (mobile) await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });

function top(profile, n = 35) {
  const byId = new Map(profile.nodes.map((x) => [x.id, x]));
  const self = new Map();
  const dt = profile.timeDeltas;
  profile.samples.forEach((id, i) => {
    const node = byId.get(id);
    const f = node.callFrame;
    if (["(idle)", "(program)", "(garbage collector)"].includes(f.functionName)) return;
    const file = f.url.split("/").pop()?.split("?")[0] || "";
    const key = `${f.functionName || "(anonyme)"}  ${file}:${f.lineNumber + 1}`;
    self.set(key, (self.get(key) ?? 0) + (dt[i] ?? 0) / 1000);
  });
  return [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, v]) => `${Math.round(v).toString().padStart(6)} ms  ${k}`);
}

await cdp.send("Profiler.enable");
await cdp.send("Profiler.setSamplingInterval", { interval: 200 });
await page.goto("about:blank");
await cdp.send("Profiler.start");
await page.goto(url);
await page.getByTestId("zone-editor").waitFor({ timeout: 180_000 });
await page.waitForFunction(() => !document.body.innerText.includes("Chargement du patron"), null, { timeout: 180_000 });
await page.waitForTimeout(3000);
let { profile } = await cdp.send("Profiler.stop");
console.log("=== CHARGEMENT ===\n" + top(profile).join("\n"));

await cdp.send("Profiler.start");
await page.getByRole("button", { name: "Ajouter un texte" }).locator("visible=true").first().click();
await page.waitForTimeout(2500);
({ profile } = await cdp.send("Profiler.stop"));
console.log("=== AJOUT D'UN TEXTE ===\n" + top(profile).join("\n"));
await page.getByTestId("zone-editor").focus().catch(() => {});
await cdp.send("Profiler.start");
for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1500);
({ profile } = await cdp.send("Profiler.stop"));
console.log("=== 10 DÉPLACEMENTS ===\n" + top(profile).join("\n"));
await browser.close();
