// Trace Chrome (usage : node scripts/perf-trace.mjs <url>) : événements natifs les plus longs du
// thread principal (compilation de shaders, envoi de textures, peinture…) au chargement et à l'ajout d'un texte.
import { chromium, devices } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3000/produit/t-shirt-col-rond";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const mobile = process.argv.includes("--mobile");
const page = await (await browser.newContext(mobile ? devices["Pixel 7"] : { viewport: { width: 1440, height: 900 } })).newPage();
if (mobile) {
  // Téléphone moyen : processeur 4× plus lent, 4G
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
}

function summarize(events, label) {
  const main = new Map();
  for (const e of events) if (e.name === "thread_name" && e.args?.name === "CrRendererMain") main.set(e.pid, e.tid);
  const tops = new Map();
  for (const e of events) {
    if (e.ph !== "X" || main.get(e.pid) !== e.tid || !e.dur) continue;
    const name = e.name === "FunctionCall" ? `FunctionCall ${(e.args?.data?.functionName || "").slice(0, 40)}` : e.name;
    const t = tops.get(name) ?? { total: 0, max: 0, n: 0 };
    t.total += e.dur / 1000;
    t.max = Math.max(t.max, e.dur / 1000);
    t.n++;
    tops.set(name, t);
  }
  console.log(`=== ${label} ===`);
  for (const [k, v] of [...tops.entries()].sort((a, b) => b[1].max - a[1].max).slice(0, 30)) {
    console.log(`${Math.round(v.max).toString().padStart(6)} ms max  ${Math.round(v.total).toString().padStart(6)} ms total  ×${v.n}  ${k}`);
  }
}

async function traced(label, fn) {
  await browser.startTracing(page, { categories: ["devtools.timeline", "disabled-by-default-devtools.timeline", "v8.execute", "gpu", "blink"] });
  await fn();
  const buf = await browser.stopTracing();
  summarize(JSON.parse(buf.toString()).traceEvents, label);
}

await page.goto("about:blank");
await traced("CHARGEMENT", async () => {
  await page.goto(url);
  await page.getByTestId("zone-editor").waitFor({ timeout: 180_000 });
  await page.waitForFunction(() => !document.body.innerText.includes("Chargement du patron"), null, { timeout: 180_000 });
  await page.waitForTimeout(3000);
});
await traced("AJOUT D'UN TEXTE", async () => {
  await page.getByRole("button", { name: "Ajouter un texte" }).locator("visible=true").first().click();
  await page.waitForTimeout(2500);
});
await page.getByTestId("zone-editor").focus().catch(() => {});
await traced("10 DÉPLACEMENTS", async () => {
  for (let i = 0; i < 10; i++) await page.keyboard.press("ArrowRight");
  await page.waitForTimeout(1500);
});
await browser.close();
