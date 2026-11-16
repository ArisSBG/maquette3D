/**
 * Worker des tâches lourdes (pg-boss). Processus séparé de Next :
 *   pnpm worker
 * Il partage le code de src/ (pipeline d'assets, stockage, Prisma).
 */
import "dotenv/config";
import { JOBS, getBoss } from "@/server/queue";
import { optimizeModelJob } from "./jobs/optimize-model";

async function main() {
  const boss = await getBoss();

  await boss.work(JOBS.optimizeModel.name, async (jobs) => {
    for (const job of jobs) await optimizeModelJob(JOBS.optimizeModel.schema.parse(job.data));
  });

  console.log("[worker] prêt — files :", Object.values(JOBS).map((j) => j.name).join(", "));

  const stop = async () => {
    console.log("[worker] arrêt…");
    await boss.stop({ graceful: true, timeout: 20_000 });
    process.exit(0);
  };
  process.on("SIGINT", stop);
  process.on("SIGTERM", stop);
}

main().catch((error) => {
  console.error("[worker] échec du démarrage", error);
  process.exit(1);
});
