import type { Metadata } from "next";
import Link from "next/link";
import { Box, Plus, TriangleAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { optimizeReportSchema } from "@/lib/assets/report";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { PRODUCT_STATUS_LABELS, type ProductStatus } from "@/lib/schemas/enums";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Produits 3D" };

const STATUS_VARIANT: Record<ProductStatus, "success" | "muted" | "warning"> = { PUBLISHED: "success", DRAFT: "warning", ARCHIVED: "muted" };

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ categorie?: string }> }) {
  await requirePage("product.view");
  const { categorie } = await searchParams;
  const categories = await db.productCategory.findMany({
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: { id: true, name: true, slug: true, _count: { select: { products: true } } },
  });
  const current = categories.find((c) => c.slug === categorie);
  const total = categories.reduce((a, c) => a + c._count.products, 0);
  const products = await db.product.findMany({
    where: current ? { categoryId: current.id } : undefined,
    orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      basePrice: true,
      category: { select: { name: true } },
      modelAsset: { select: { bytes: true, triangles: true, meta: true } },
      _count: { select: { zones: true, colors: true, mockups: true } },
      zones: { where: { needsReview: true }, select: { id: true } },
    },
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-extrabold text-brand">Produits 3D</h1>
          <p className="text-sm text-muted-foreground">Modèles, zones d&apos;impression, couleurs et prix des produits personnalisables.</p>
        </div>
        <Button asChild>
          <Link href="/admin/produits/nouveau">
            <Plus aria-hidden /> Nouveau produit
          </Link>
        </Button>
      </div>

      <nav aria-label="Filtrer par catégorie" className="flex flex-wrap items-center gap-1 rounded-xl border bg-white p-1">
        {[undefined, ...categories].map((c) => (
          <Link
            key={c?.id ?? "toutes"}
            href={c ? `/admin/produits?categorie=${c.slug}` : "/admin/produits"}
            aria-current={current?.id === c?.id ? "page" : undefined}
            className={cn(
              "rounded-lg px-3 py-1.5 text-sm font-medium",
              current?.id === c?.id ? "bg-brand-50 text-brand" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {c ? c.name : "Toutes"} <span className="tabular text-xs opacity-70">{c ? c._count.products : total}</span>
          </Link>
        ))}
        <Link href="/admin/categories" className="ml-auto rounded-lg px-3 py-1.5 text-sm font-semibold text-brand hover:underline">
          Gérer les catégories
        </Link>
      </nav>

      {products.length === 0 ? (
        <div className="rounded-xl border border-dashed bg-card p-10 text-center">
          <p className="font-semibold">{current ? `Aucun produit dans « ${current.name} ».` : "Aucun produit pour l'instant."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Créez un produit, puis envoyez son modèle 3D au format .glb.</p>
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="bg-muted/60 text-left text-xs text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Produit</th>
                <th className="hidden px-4 py-3 font-semibold md:table-cell">Modèle 3D</th>
                <th className="hidden px-4 py-3 font-semibold sm:table-cell">Zones</th>
                {FEATURES.pricing ? <th className="hidden px-4 py-3 text-right font-semibold lg:table-cell">Prix de base</th> : null}
                <th className="px-4 py-3 font-semibold">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((p) => {
                const report = optimizeReportSchema.safeParse(p.modelAsset?.meta);
                const blocking = report.success && !report.data.publishable;
                return (
                  <tr key={p.id} className="hover:bg-muted/40">
                    <td className="px-4 py-3">
                      <Link href={`/admin/produits/${p.id}`} className="font-bold text-brand hover:underline">
                        {p.name}
                      </Link>
                      <p className="text-xs text-muted-foreground">{p.category.name}</p>
                    </td>
                    <td className="hidden px-4 py-3 md:table-cell">
                      {p.modelAsset ? (
                        <span className="tabular flex items-center gap-1.5">
                          {blocking ? <TriangleAlert className="size-4 text-danger" aria-label="Alertes bloquantes" /> : <Box className="size-4 text-brand/60" aria-hidden />}
                          {new Intl.NumberFormat("fr-FR").format(p.modelAsset.triangles ?? 0)} tri. · {Math.round(p.modelAsset.bytes / 1024)} Ko
                        </span>
                      ) : (
                        <span className="text-muted-foreground">Aucun</span>
                      )}
                    </td>
                    <td className="hidden px-4 py-3 sm:table-cell">
                      <span className="tabular">{p._count.zones}</span>
                      {p.zones.length > 0 ? <span className="ml-2 text-xs text-amber-700">{p.zones.length} à vérifier</span> : null}
                    </td>
                    {FEATURES.pricing ? <td className="tabular hidden px-4 py-3 text-right lg:table-cell">{formatFcfa(p.basePrice)}</td> : null}
                    <td className="px-4 py-3">
                      <Badge variant={STATUS_VARIANT[p.status]}>{PRODUCT_STATUS_LABELS[p.status]}</Badge>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
