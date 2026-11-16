import "server-only";
import { createHash } from "node:crypto";
import { RateLimiterPrisma, RateLimiterRes } from "rate-limiter-flexible";
import { db } from "@/server/db";

/**
 * Limites de débit, stockées dans Postgres (table RateLimit) : pas de Redis à opérer,
 * et les compteurs sont partagés entre les instances Next et le worker.
 */
export const RATE_LIMITS = {
  /** Tentatives de connexion par email */
  login: { points: 8, duration: 15 * 60 },
  /** Uploads publics de logos par IP */
  upload: { points: 10, duration: 10 * 60 },
  /** Exports (4 vues + filigrane serveur) par IP */
  export: { points: 20, duration: 60 * 60 },
  /** Demandes de devis par IP */
  quoteIp: { points: 5, duration: 60 * 60 },
  /** Demandes de devis par numéro de téléphone */
  quotePhone: { points: 3, duration: 60 * 60 },
  /** Création / sauvegarde de maquettes par IP */
  mockupSave: { points: 60, duration: 60 * 60 },
} as const satisfies Record<string, { points: number; duration: number }>;

export type RateLimitName = keyof typeof RATE_LIMITS;

const limiters = new Map<RateLimitName, RateLimiterPrisma>();

function limiter(name: RateLimitName): RateLimiterPrisma {
  let l = limiters.get(name);
  if (!l) {
    l = new RateLimiterPrisma({
      storeClient: db,
      tableName: "rateLimit", // nom du délégué Prisma (db.rateLimit)
      keyPrefix: `rl:${name}`,
      ...RATE_LIMITS[name],
    });
    limiters.set(name, l);
  }
  return l;
}

export type RateLimitResult = { ok: true; remaining: number } | { ok: false; retryAfterSec: number };

/**
 * Consomme un point. La clé (IP, email, téléphone) est hachée : aucune donnée
 * personnelle en clair dans la table des compteurs.
 */
export async function consumeRateLimit(name: RateLimitName, rawKey: string): Promise<RateLimitResult> {
  const key = hashKey(rawKey);
  try {
    const res = await limiter(name).consume(key);
    return { ok: true, remaining: res.remainingPoints };
  } catch (error) {
    if (error instanceof RateLimiterRes) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil(error.msBeforeNext / 1000)) };
    }
    // Panne du stockage : on journalise et on laisse passer plutôt que de bloquer tous les clients.
    console.error("[ratelimit] stockage indisponible", error);
    return { ok: true, remaining: 0 };
  }
}

/**
 * Vérifie sans consommer (ex. connexion : seuls les échecs comptent, via consumeRateLimit,
 * et un succès remet le compteur à zéro avec resetRateLimit).
 */
export async function checkRateLimit(name: RateLimitName, rawKey: string): Promise<RateLimitResult> {
  try {
    const res = await limiter(name).get(hashKey(rawKey));
    if (res && res.consumedPoints >= RATE_LIMITS[name].points) {
      return { ok: false, retryAfterSec: Math.max(1, Math.ceil(res.msBeforeNext / 1000)) };
    }
    return { ok: true, remaining: RATE_LIMITS[name].points - (res?.consumedPoints ?? 0) };
  } catch (error) {
    console.error("[ratelimit] stockage indisponible", error);
    return { ok: true, remaining: 0 };
  }
}

export async function resetRateLimit(name: RateLimitName, rawKey: string): Promise<void> {
  try {
    await limiter(name).delete(hashKey(rawKey));
  } catch (error) {
    console.error("[ratelimit] stockage indisponible", error);
  }
}

function hashKey(rawKey: string): string {
  return createHash("sha256").update(rawKey.toLowerCase()).digest("hex").slice(0, 32);
}
