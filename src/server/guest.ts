import "server-only";
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies, headers } from "next/headers";

/**
 * Identité d'un client invité (pas de compte) : un jeton aléatoire dans un cookie httpOnly.
 * En base, on ne stocke que son empreinte SHA-256 : elle prouve qu'un upload ou une maquette
 * appartient à ce navigateur, sans qu'une fuite de la base permette d'usurper le client.
 */
const COOKIE = "chart_guest";
const MAX_AGE = 60 * 60 * 24 * 365; // 1 an : le client retrouve ses maquettes sur ce téléphone

export function hashGuestKey(key: string): string {
  return createHash("sha256").update(`guest:${key}`).digest("hex");
}

/** Empreinte du client courant, ou null s'il n'a pas encore de cookie. */
export async function currentGuestHash(): Promise<string | null> {
  const value = (await cookies()).get(COOKIE)?.value;
  return value && /^[A-Za-z0-9_-]{32,64}$/.test(value) ? hashGuestKey(value) : null;
}

/** Empreinte du client courant ; crée le cookie au besoin (route handlers / Server Actions uniquement). */
export async function ensureGuestHash(): Promise<string> {
  const existing = await currentGuestHash();
  if (existing) return existing;
  const key = randomBytes(24).toString("base64url");
  (await cookies()).set(COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: MAX_AGE,
  });
  return hashGuestKey(key);
}

export function sameHash(a: string | null | undefined, b: string | null | undefined): boolean {
  if (!a || !b || a.length !== b.length) return false;
  return timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

/** IP du client pour le rate limit (première valeur de X-Forwarded-For derrière le proxy). */
export async function requestIp(): Promise<string> {
  const h = await headers();
  return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "local";
}
