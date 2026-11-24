"use server";

/**
 * Catégories de produits. Chaque action : droits vérifiés en base, entrée validée par zod,
 * écriture journalisée.
 */
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { Prisma } from "@/generated/prisma/client";
import { categorySchema } from "@/lib/schemas/category";
import { slugify } from "@/lib/schemas/product";
import { writeAudit } from "@/server/audit";
import { requireAction } from "@/server/auth-guard";
import { db } from "@/server/db";
import type { ActionState } from "./products";

const idSchema = z.string().min(1).max(40);

function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}

const isUnique = (e: unknown) => e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";

function revalidateAll() {
  revalidatePath("/admin/categories");
  revalidatePath("/admin/produits");
  revalidatePath("/");
}

export async function createCategory(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("category.write");
  const raw = Object.fromEntries(formData);
  const parsed = categorySchema.safeParse({ ...raw, slug: raw.slug || slugify(String(raw.name ?? "")), active: raw.active ?? "on" });
  if (!parsed.success) return { error: "Vérifiez les champs en rouge.", fieldErrors: fieldErrors(parsed.error) };
  try {
    const max = await db.productCategory.aggregate({ _max: { sortOrder: true } });
    const c = await db.productCategory.create({ data: { ...parsed.data, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
    await writeAudit({ userId: user.id, action: "category.create", entity: "ProductCategory", entityId: c.id, diff: parsed.data });
  } catch (e) {
    if (isUnique(e)) return { fieldErrors: { slug: "Cette adresse est déjà utilisée par une autre catégorie." } };
    throw e;
  }
  revalidateAll();
  return { ok: true };
}

/** Création express depuis la fiche produit : renvoie l'id pour la sélectionner aussitôt. */
export async function quickCreateCategory(name: string): Promise<{ id?: string; name?: string; error?: string }> {
  const user = await requireAction("category.write");
  const parsed = categorySchema.safeParse({ name, slug: slugify(name), active: true });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Nom invalide." };
  const existing = await db.productCategory.findUnique({ where: { slug: parsed.data.slug }, select: { id: true, name: true } });
  if (existing) return existing;
  const max = await db.productCategory.aggregate({ _max: { sortOrder: true } });
  const c = await db.productCategory.create({ data: { ...parsed.data, sortOrder: (max._max.sortOrder ?? 0) + 1 } });
  await writeAudit({ userId: user.id, action: "category.create", entity: "ProductCategory", entityId: c.id, diff: parsed.data });
  revalidateAll();
  return { id: c.id, name: c.name };
}

export async function updateCategory(categoryId: string, _prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await requireAction("category.write");
  idSchema.parse(categoryId);
  const raw = Object.fromEntries(formData);
  const parsed = categorySchema.safeParse({ ...raw, active: raw.active ?? false });
  if (!parsed.success) return { error: "Vérifiez les champs en rouge.", fieldErrors: fieldErrors(parsed.error) };
  try {
    await db.productCategory.update({ where: { id: categoryId }, data: parsed.data });
  } catch (e) {
    if (isUnique(e)) return { fieldErrors: { slug: "Cette adresse est déjà utilisée par une autre catégorie." } };
    throw e;
  }
  await writeAudit({ userId: user.id, action: "category.update", entity: "ProductCategory", entityId: categoryId, diff: parsed.data });
  revalidateAll();
  return { ok: true };
}

/** Monte ou descend une catégorie d'un cran dans l'ordre d'affichage du catalogue. */
export async function moveCategory(categoryId: string, direction: "up" | "down"): Promise<ActionState> {
  const user = await requireAction("category.write");
  idSchema.parse(categoryId);
  z.enum(["up", "down"]).parse(direction);
  const all = await db.productCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true } });
  const i = all.findIndex((c) => c.id === categoryId);
  const j = direction === "up" ? i - 1 : i + 1;
  if (i < 0 || j < 0 || j >= all.length) return { ok: true };
  [all[i], all[j]] = [all[j]!, all[i]!];
  await db.$transaction(all.map((c, k) => db.productCategory.update({ where: { id: c.id }, data: { sortOrder: k + 1 } })));
  await writeAudit({ userId: user.id, action: "category.reorder", entity: "ProductCategory", entityId: categoryId, diff: { direction } });
  revalidateAll();
  return { ok: true };
}

/** Suppression seulement si la catégorie est vide : on ne laisse jamais un produit orphelin. */
export async function deleteCategory(categoryId: string): Promise<ActionState> {
  const user = await requireAction("category.write");
  idSchema.parse(categoryId);
  const count = await db.product.count({ where: { categoryId } });
  if (count > 0) return { error: `Cette catégorie contient ${count} produit${count > 1 ? "s" : ""} : déplacez-les d'abord.` };
  await db.productCategory.delete({ where: { id: categoryId } });
  await writeAudit({ userId: user.id, action: "category.delete", entity: "ProductCategory", entityId: categoryId });
  revalidateAll();
  return { ok: true };
}
