// Mesure de performance d'une page (usage : node scripts/perf-probe.mjs <url> [--mobile])
// Chargement, rendu du patron, tâches longues du thread principal, poids réseau, et coût d'un glisser.
import { chromium, devices } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3100/produit/t-shirt-col-rond";
const mobile = process.argv.includes("--mobile");
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const context = await browser.newContext(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 900 } });
const page = await context.newPage();
const cdp = await context.newCDPSession(page);
if (mobile) {
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
}
await page.addInitScript(() => {
  window.__long = [];
  new PerformanceObserver((l) => l.getEntries().forEach((e) => window.__long.push(e.duration))).observe({ type: "longtask", buffered: true });
  window.__lcp = 0;
  new PerformanceObserver((l) => l.getEntries().forEach((e) => (window.__lcp = e.startTime))).observe({ type: "largest-contentful-paint", buffered: true });
});
const bytes = {};
page.on("response", async (r) => {
  const type = r.request().resourceType();
  const len = Number((await r.allHeaders())["content-length"] ?? 0);
  bytes[type] = (bytes[type] ?? 0) + len;
});

const t0 = Date.now();
await page.goto(url, { waitUntil: "load" });
const tLoad = Date.now() - t0;
await page.getByTestId("zone-editor").waitFor({ timeout: 120_000 });
await page.waitForFunction(() => !document.body.innerText.includes("Chargement du patron"), null, { timeout: 120_000 });
const tPattern = Date.now() - t0;
await page.waitForTimeout(3000);
const nav = await page.evaluate(() => {
  const n = performance.getEntriesByType("navigation")[0];
  const long = window.__long;
  return { ttfb: Math.round(n.responseStart), dcl: Math.round(n.domContentLoadedEventEnd), lcp: Math.round(window.__lcp), longTasks: long.length, tbt: Math.round(long.reduce((a, d) => a + Math.max(0, d - 50), 0)), maxTask: Math.round(Math.max(0, ...long)) };
});

// Coût d'une interaction : ajouter un texte puis le déplacer au clavier 20 fois
await page.evaluate(() => (window.__long = []));
await page.getByRole("button", { name: "Ajouter un texte" }).locator("visible=true").first().click();
await page.waitForTimeout(500);
const editor = page.getByTestId("zone-editor");
await editor.focus().catch(() => {});
const tKeys = Date.now();
for (let i = 0; i < 20; i++) await page.keyboard.press("ArrowRight");
await page.waitForTimeout(1000);
const interaction = await page.evaluate(() => ({ longTasks: window.__long.length, maxTask: Math.round(Math.max(0, ...window.__long)), total: Math.round(window.__long.reduce((a, b) => a + b, 0)) }));
const memory = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null));

console.log(JSON.stringify({ url, mobile, tLoadMs: tLoad, tPatternMs: tPattern, ...nav, interaction: { ...interaction, keysMs: Date.now() - tKeys - 1000 }, heapMb: memory, kb: Object.fromEntries(Object.entries(bytes).map(([k, v]) => [k, Math.round(v / 1024)])) }, null, 1));
await browser.close();
