import "server-only";
import { PgBoss } from "pg-boss";
import { z } from "zod";

/**
 * File de jobs (pg-boss, stockée dans Postgres, schéma « pgboss »).
 * L'application Next ne fait qu'ENVOYER des jobs ; ils sont exécutés par le worker (`pnpm worker`).
 */
export const JOBS = {
  optimizeModel: {
    name: "optimize-model",
    schema: z.object({ productId: z.string(), sourceAssetId: z.string() }),
  },
} as const;

export type JobKey = keyof typeof JOBS;
export type JobPayload<K extends JobKey> = z.infer<(typeof JOBS)[K]["schema"]>;

const globalForBoss = globalThis as unknown as { boss?: Promise<PgBoss> };

export function getBoss(): Promise<PgBoss> {
  globalForBoss.boss ??= (async () => {
    const url = process.env.DATABASE_URL;
    if (!url) throw new Error("DATABASE_URL manquant");
    const boss = new PgBoss({ connectionString: url.replace(/\?schema=.*$/, "") });
    boss.on("error", (error) => console.error("[pg-boss]", error));
    await boss.start();
    for (const job of Object.values(JOBS)) await boss.createQueue(job.name);
    return boss;
  })();
  return globalForBoss.boss;
}

export async function enqueue<K extends JobKey>(key: K, payload: JobPayload<K>): Promise<string | null> {
  const job = JOBS[key];
  const boss = await getBoss();
  return boss.send(job.name, job.schema.parse(payload), { retryLimit: 2, retryDelay: 15, expireInSeconds: 600 });
}
