/**
 * CLI du pipeline d'assets (même code que le job « optimize-model »).
 *
 *   pnpm assets:optimize modele.glb            → modele.optimized.glb + rapport
 *   pnpm assets:optimize modele.glb --mobile   → textures 1024 px
 *   pnpm assets:inspect modele.glb             → rapport seul
 */
import { readFile, writeFile } from "node:fs/promises";
import { MODEL_BUDGET } from "../src/lib/assets/budgets";
import { inspectGlb, optimizeGlb } from "../src/lib/assets/optimize";
import type { AssetAlert, ModelStats } from "../src/lib/assets/report";

const fr = new Intl.NumberFormat("fr-FR");
const ko = (bytes: number) => `${fr.format(Math.round(bytes / 1024))} Ko`;

function printStats(label: string, s: ModelStats) {
  console.log(`\n${label}`);
  console.log(`  poids      ${ko(s.bytes)}`);
  console.log(`  triangles  ${fr.format(s.triangles)}`);
  console.log(`  meshes     ${s.meshes.join(", ") || "—"}`);
  console.log(`  matériaux  ${s.materials.join(", ") || "—"}`);
  const size = s.bounds.max.map((v, i) => ((v - (s.bounds.min[i] ?? 0)) * 100).toFixed(1));
  console.log(`  dimensions ${size.join(" × ")} cm`);
  for (const z of s.printZones) {
    console.log(`  zone       ${z.meshName}  ${z.sizeMm.map((n) => n.toFixed(0)).join(" × ")} mm  UV ${z.uvInUnitRange ? "OK" : "à corriger"}`);
  }
}

function printAlerts(alerts: AssetAlert[]) {
  if (alerts.length === 0) return console.log("\nAucune alerte.");
  console.log("\nAlertes");
  for (const a of alerts) console.log(`  [${a.level}] ${a.message}`);
}

async function main() {
  const args = process.argv.slice(2);
  const file = args.find((a) => !a.startsWith("--"));
  if (!file) {
    console.error("Usage : pnpm assets:optimize <fichier.glb> [--mobile] [--inspect]");
    process.exit(2);
  }
  const input = new Uint8Array(await readFile(file));

  if (args.includes("--inspect")) {
    const { stats, alerts } = await inspectGlb(input);
    printStats(file, stats);
    printAlerts(alerts);
    return;
  }

  const textureSize = args.includes("--mobile") ? MODEL_BUDGET.textureSizeMobile : MODEL_BUDGET.textureSize;
  const { output, report } = await optimizeGlb(input, { textureSize });
  const outFile = file.replace(/\.glb$/i, "") + (args.includes("--mobile") ? ".mobile" : ".optimized") + ".glb";
  await writeFile(outFile, output);

  printStats("Avant", report.before);
  printStats("Après", report.after);
  console.log(`\n  gain       ${Math.round((1 - report.after.bytes / report.before.bytes) * 100)} % en ${report.durationMs} ms${report.simplified ? " (géométrie simplifiée)" : ""}`);
  printAlerts(report.alerts);
  console.log(`\n→ ${outFile}`);
  if (!report.publishable) process.exitCode = 1;
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
