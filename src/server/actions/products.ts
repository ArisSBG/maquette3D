"use server";

/**
 * Actions du back office produits. Chaque action : droits vérifiés en base (requireAction),
 * entrée validée par zod, écriture journalisée (AuditLog).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { printZoneSchema, productColorSchema, productGeneralSchema } from "@/lib/schemas/product";
import { writeAudit } from "@/server/audit";
import { requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";
import { publicationBlockers } from "@/server/queries/admin-products";
import { warmUvLayouts } from "@/server/uv-layout";

export interface ActionState {
  ok?: boolean;
  error?: string;
  fieldErrors?: Record<string, string>;
}

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

function isUniqueViolation(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}

function revalidateProduct(id: string, slug?: string) {
  revalidatePath("/admin/produits");
  revalidatePath(`/admin/produits/${id}`);
  revalidatePath("/");
  if (slug) revalidatePath(`/produit/${slug}`);
}

export async function createProduct(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("product.write");
  const parsed = productGeneralSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez les champs en rouge.", fieldErrors: fieldErrors(parsed.error) };

  let id: string;
  try {
    const product = await db.product.create({ data: { ...parsed.data, status: "DRAFT" } });
    id = product.id;
  } catch (e) {
    if (isUniqueViolation(e)) return { fieldErrors: { slug: "Cette adresse est déjà utilisée par un autre produit." } };
    throw e;
  }
  await writeAudit({ userId: user.id, action: "product.create", entity: "Product", entityId: id, diff: parsed.data });
  revalidatePath("/admin/produits");
  redirect(`/admin/produits/${id}?onglet=modele`);
}

export async function updateProductGeneral(productId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("product.write");
  const parsed = productGeneralSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez les champs en rouge.", fieldErrors: fieldErrors(parsed.error) };
  try {
    await db.product.update({ where: { id: productId }, data: parsed.data });
  } catch (e) {
    if (isUniqueViolation(e)) return { fieldErrors: { slug: "Cette adresse est déjà utilisée par un autre produit." } };
    throw e;
  }
  await writeAudit({ userId: user.id, action: "product.update", entity: "Product", entityId: productId, diff: parsed.data });
  revalidateProduct(productId, parsed.data.slug);
  return { ok: true };
}

export async function setProductStatus(productId: string, status: "DRAFT" | "PUBLISHED" | "ARCHIVED"): Promise<ActionState> {
  const user = await requireAction("product.write");
  z.enum(["DRAFT", "PUBLISHED", "ARCHIVED"]).parse(status);
  if (status === "PUBLISHED") {
    const blockers = await publicationBlockers(productId);
    if (blockers.length > 0) return { error: blockers.join(" ") };
  }
  const p = await db.product.update({ where: { id: productId }, data: { status }, select: { slug: true } });
  await writeAudit({ userId: user.id, action: `product.${status.toLowerCase()}`, entity: "Product", entityId: productId });
  revalidateProduct(productId, p.slug);
  return { ok: true };
}

export async function saveZone(productId: string, input: unknown): Promise<ActionState> {
  const user = await requireAction("product.write");
  const parsed = printZoneSchema.safeParse(input);
  if (!parsed.success) return { error: "Vérifiez les champs de la zone.", fieldErrors: fieldErrors(parsed.error) };
  const { id, ...data } = parsed.data;
  try {
    if (id) {
      // Vérifie que la zone appartient bien à ce produit (pas d'IDOR).
      await db.printZone.update({ where: { id, productId }, data: { ...data, needsReview: false } });
    } else {
      const max = await db.printZone.aggregate({ where: { productId }, _max: { sortOrder: true } });
      await db.printZone.create({ data: { ...data, productId, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    }
  } catch (e) {
    if (isUniqueViolation(e)) return { fieldErrors: { slug: "Ce code de zone existe déjà pour ce produit." } };
    throw e;
  }
  await writeAudit({ userId: user.id, action: id ? "zone.update" : "zone.create", entity: "Product", entityId: productId, diff: data });
  // Nouveau mesh de zone : patron recalculé maintenant plutôt qu'au premier client.
  await warmUvLayouts(productId);
  const p = await db.product.findUnique({ where: { id: productId }, select: { slug: true } });
  revalidateProduct(productId, p?.slug);
  return { ok: true };
}

export async function deleteZone(productId: string, zoneId: string): Promise<ActionState> {
  const user = await requireAction("product.write");
  await db.printZone.delete({ where: { id: zoneId, productId } });
  await writeAudit({ userId: user.id, action: "zone.delete", entity: "Product", entityId: productId, diff: { zoneId } });
  revalidateProduct(productId);
  return { ok: true };
}

export async function addColor(productId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("product.write");
  const parsed = productColorSchema.safeParse(Object.fromEntries(formData));
  if (!parsed.success) return { error: "Vérifiez la couleur.", fieldErrors: fieldErrors(parsed.error) };
  const count = await db.productColor.count({ where: { productId } });
  await db.productColor.create({ data: { ...parsed.data, productId, isDefault: count === 0, sortOrder: count } });
  await writeAudit({ userId: user.id, action: "color.create", entity: "Product", entityId: productId, diff: parsed.data });
  revalidateProduct(productId);
  return { ok: true };
}

export async function setDefaultColor(productId: string, colorId: string): Promise<void> {
  const user = await requireAction("product.write");
  await db.$transaction([
    db.productColor.updateMany({ where: { productId }, data: { isDefault: false } }),
    db.productColor.update({ where: { id: colorId, productId }, data: { isDefault: true } }),
  ]);
  await writeAudit({ userId: user.id, action: "color.default", entity: "Product", entityId: productId, diff: { colorId } });
  revalidateProduct(productId);
}

export async function deleteColor(productId: string, colorId: string): Promise<void> {
  const user = await requireAction("product.write");
  await db.productColor.delete({ where: { id: colorId, productId } });
  await writeAudit({ userId: user.id, action: "color.delete", entity: "Product", entityId: productId, diff: { colorId } });
  revalidateProduct(productId);
}
