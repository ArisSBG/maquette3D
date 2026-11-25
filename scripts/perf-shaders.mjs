// Coût de compilation des shaders par programme (usage : node scripts/perf-shaders.mjs <url>) :
// chaque appel WebGL qui attend la fin d'une compilation est chronométré et rattaché à son programme.
import { chromium } from "@playwright/test";

const url = process.argv[2] ?? "http://localhost:3100/produit/t-shirt-col-rond";
const browser = await chromium.launch({ channel: process.env.E2E_CHANNEL || undefined });
const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
await page.addInitScript(() => {
  const stats = (window.__shaders = []);
  for (const Ctx of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
    if (!Ctx) continue;
    const P = Ctx.prototype;
    const names = new WeakMap();
    const srcOf = new WeakMap();
    const origSource = P.shaderSource;
    P.shaderSource = function (sh, src) {
      const type = src.match(/#define SHADER_TYPE (\w+)/)?.[1] ?? "";
      const name = src.match(/#define SHADER_NAME ([^\n]*)/)?.[1]?.trim() ?? "";
      srcOf.set(sh, `${type} ${name}`.trim() || (src.length > 0 ? `inconnu(${src.length})` : "vide"));
      return origSource.call(this, sh, src);
    };
    const origAttach = P.attachShader;
    P.attachShader = function (prog, sh) {
      if (!names.has(prog)) names.set(prog, srcOf.get(sh));
      return origAttach.call(this, prog, sh);
    };
    for (const fn of ["getProgramParameter", "getActiveUniform", "getUniformLocation", "getActiveAttrib", "getAttribLocation", "getProgramInfoLog"]) {
      const orig = P[fn];
      P[fn] = function (prog, ...rest) {
        const t = performance.now();
        const r = orig.call(this, prog, ...rest);
        const d = performance.now() - t;
        if (d > 2) stats.push({ name: names.get(prog) ?? "?", fn, d: Math.round(d), param: fn === "getProgramParameter" ? rest[0] : undefined });
        return r;
      };
    }
  }
});
await page.goto(url);
await page.getByTestId("zone-editor").waitFor({ timeout: 180_000 });
await page.waitForFunction(() => !document.body.innerText.includes("Chargement du patron"), null, { timeout: 180_000 });
await page.waitForTimeout(4000);
const stats = await page.evaluate(() => window.__shaders);
const by = new Map();
for (const s of stats) {
  const k = `${s.name} · ${s.fn}${s.param ? `(0x${s.param.toString(16)})` : ""}`;
  by.set(k, (by.get(k) ?? 0) + s.d);
}
console.log(`total bloquant : ${stats.reduce((a, s) => a + s.d, 0)} ms`);
for (const [k, v] of [...by.entries()].sort((a, b) => b[1] - a[1])) console.log(`${String(v).padStart(6)} ms  ${k}`);
await browser.close();
