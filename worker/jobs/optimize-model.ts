import type { JobPayload } from "@/server/queue";
import { processModelSource } from "@/server/models";

export async function optimizeModelJob({ productId, sourceAssetId }: JobPayload<"optimizeModel">): Promise<void> {
  const report = await processModelSource(productId, sourceAssetId);
  console.log(
    `[optimize-model] produit ${productId} : ${report.before.triangles} → ${report.after.triangles} triangles, ` +
      `${Math.round(report.before.bytes / 1024)} → ${Math.round(report.after.bytes / 1024)} Ko, ` +
      `${report.alerts.length} alerte(s), publiable : ${report.publishable ? "oui" : "non"}`,
  );
}
