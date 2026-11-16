import "server-only";
import { headers } from "next/headers";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

export interface AuditEntry {
  userId?: string | null;
  action: string;
  entity: string;
  entityId: string;
  diff?: Prisma.InputJsonValue;
}

/** Journalise une action. Ne fait jamais échouer l'action métier si l'écriture du journal échoue. */
export async function writeAudit(entry: AuditEntry): Promise<void> {
  try {
    await db.auditLog.create({
      data: {
        userId: entry.userId ?? null,
        action: entry.action,
        entity: entry.entity,
        entityId: entry.entityId,
        diff: entry.diff,
        ip: await clientIp(),
      },
    });
  } catch (error) {
    console.error("[audit] écriture impossible", entry.action, error);
  }
}

/** IP du client (derrière le proxy : première valeur de X-Forwarded-For). */
export async function clientIp(): Promise<string | null> {
  try {
    const h = await headers();
    return h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || null;
  } catch {
    return null; // hors contexte de requête (scripts, worker)
  }
}
