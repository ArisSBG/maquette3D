"use server";

import { revalidatePath } from "next/cache";
import { mockupStatusSchema } from "@/lib/schemas/enums";
import { writeAudit } from "@/server/audit";
import { requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";

/** Change le statut d'une maquette client (Brouillon / Exportée / Livrée), avec journal. */
export async function setMockupStatus(mockupId: string, status: string): Promise<{ ok?: boolean; error?: string }> {
  const user = await requireAction("mockup.update");
  const parsed = mockupStatusSchema.safeParse(status);
  if (!parsed.success) return { error: "Statut inconnu." };
  const before = await db.mockup.findUnique({ where: { id: mockupId }, select: { status: true } });
  if (!before) return { error: "Maquette introuvable." };
  await db.mockup.update({ where: { id: mockupId }, data: { status: parsed.data } });
  await writeAudit({ userId: user.id, action: "mockup.status", entity: "Mockup", entityId: mockupId, diff: { from: before.status, to: parsed.data } });
  revalidatePath("/admin/maquettes");
  revalidatePath(`/admin/maquettes/${mockupId}`);
  return { ok: true };
}
