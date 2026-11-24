import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, ExternalLink } from "lucide-react";
import { ColorsEditor } from "@/components/admin/colors-editor";
import { ModelReport, ModelUpload } from "@/components/admin/model-upload";
import { ProductGeneralForm } from "@/components/admin/product-general-form";
import { ProductImageUpload } from "@/components/admin/product-image-upload";
import { ProductStatusButton } from "@/components/admin/product-status";
import { ZonesEditor } from "@/components/admin/zones-editor";
import { Badge } from "@/components/ui/badge";
import { Configurator } from "@/features/configurator/configurator";
import { optimizeReportSchema } from "@/lib/assets/report";
import { PRODUCT_STATUS_LABELS } from "@/lib/schemas/enums";
import { cn } from "@/lib/utils";
import { updateProductGeneral } from "@/server/actions/products";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";
import { publicationBlockers } from "@/server/queries/admin-products";
import { getProductForAdmin, toConfiguratorProduct } from "@/server/queries/products";
import { publicUrl } from "@/server/storage";

export const metadata: Metadata = { title: "Produit" };

const TABS = [
  { key: "general", label: "Informations" },
  { key: "modele", label: "Modèle 3D" },
  { key: "zones", label: "Zones d'impression" },
  { key: "couleurs", label: "Couleurs" },
  { key: "apercu", label: "Tester" },
] as const;
type TabKey = (typeof TABS)[number]["key"];

export default async function ProductAdminPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ onglet?: string }> }) {
  await requirePage("product.write");
  const { id } = await params;
  const { onglet } = await searchParams;
  const tab: TabKey = TABS.some((t) => t.key === onglet) ? (onglet as TabKey) : "general";

  const product = await db.product.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      slug: true,
      status: true,
      description: true,
      basePrice: true,
      minQuantity: true,
      categoryId: true,
      modelAsset: { select: { meta: true } },
      thumbnailAsset: { select: { key: true } },
      zones: { orderBy: { sortOrder: "asc" } },
      colors: { orderBy: { sortOrder: "asc" }, select: { id: true, name: true, hex: true, isDefault: true, _count: { select: { mockups: true } } } },
    },
  });
  if (!product) notFound();

  const [categories, blockers] = await Promise.all([
    db.productCategory.findMany({ orderBy: [{ sortOrder: "asc" }, { name: "asc" }], select: { id: true, name: true } }),
    publicationBlockers(product.id),
  ]);
  const report = optimizeReportSchema.safeParse(product.modelAsset?.meta);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/produits" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-brand">
            <ChevronLeft className="size-4" aria-hidden /> Produits 3D
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-extrabold text-brand">{product.name}</h1>
            <Badge variant={product.status === "PUBLISHED" ? "success" : "warning"}>{PRODUCT_STATUS_LABELS[product.status]}</Badge>
          </div>
          {product.status === "PUBLISHED" ? (
            <Link href={`/produit/${product.slug}`} target="_blank" className="mt-1 inline-flex items-center gap-1 text-sm font-medium text-brand hover:underline">
              Voir la page client <ExternalLink className="size-3.5" aria-hidden />
            </Link>
          ) : null}
        </div>
        <ProductStatusButton productId={product.id} status={product.status} blockers={blockers} />
      </div>

      {blockers.length > 0 && product.status !== "PUBLISHED" ? (
        <div className="rounded-xl border border-select bg-select-100/50 px-4 py-3 text-sm">
          <p className="font-bold text-amber-900">Avant de publier :</p>
          <ul className="mt-1 list-inside list-disc text-amber-900">
            {blockers.map((b) => (
              <li key={b}>{b}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <nav aria-label="Sections du produit" className="flex gap-1 overflow-x-auto border-b">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/admin/produits/${product.id}?onglet=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "-mb-px border-b-2 px-4 py-2.5 text-sm font-semibold whitespace-nowrap transition-colors",
              tab === t.key ? "border-brand text-brand" : "border-transparent text-muted-foreground hover:text-foreground",
            )}
          >
            {t.label}
            {t.key === "zones" && product.zones.some((z) => z.needsReview) ? <span className="ml-1.5 inline-block size-2 rounded-full bg-select" aria-label="à vérifier" /> : null}
          </Link>
        ))}
      </nav>

      {tab === "general" ? (
        <div className="space-y-8">
        <ProductImageUpload productId={product.id} url={product.thumbnailAsset ? publicUrl(product.thumbnailAsset.key) : null} />
        <ProductGeneralForm
          action={updateProductGeneral.bind(null, product.id)}
          categories={categories}
          submitLabel="Enregistrer"
          initial={{
            name: product.name,
            slug: product.slug,
            categoryId: product.categoryId,
            description: product.description ?? "",
            basePrice: product.basePrice,
            minQuantity: product.minQuantity,
          }}
        />
        </div>
      ) : null}

      {tab === "modele" ? (
        <div className="grid gap-6 xl:grid-cols-2">
          <div className="space-y-3">
            <ModelUpload productId={product.id} hasModel={Boolean(product.modelAsset)} />
            <details className="rounded-xl border bg-card px-4 py-3 text-sm">
              <summary className="cursor-pointer font-semibold">Préparer le fichier dans Blender</summary>
              <ul className="mt-2 list-inside list-disc space-y-1 text-muted-foreground">
                <li>Échelle réelle : 1 unité = 1 mètre ; le produit posé au sol, centré.</li>
                <li>Matériau du support nommé « base » (c&apos;est lui qui prend la couleur choisie).</li>
                <li>
                  Chaque surface imprimable dans un objet séparé nommé <code>print_zone_front</code>, <code>print_zone_back</code>… avec des UV qui remplissent le carré 0-1.
                </li>
                <li>Export : Fichier › Exporter › glTF 2.0, format « glTF Binary (.glb) ».</li>
              </ul>
            </details>
          </div>
          {report.success ? <ModelReport report={report.data} /> : <p className="text-sm text-muted-foreground">Aucun modèle envoyé pour l&apos;instant.</p>}
        </div>
      ) : null}

      {tab === "zones" ? (
        <ZonesEditor
          productId={product.id}
          zones={product.zones.map((z) => ({
            id: z.id,
            slug: z.slug,
            name: z.name,
            meshName: z.meshName,
            method: z.method,
            widthMm: z.widthMm,
            heightMm: z.heightMm,
            targetDpi: z.targetDpi,
            bleedMm: z.bleedMm,
            safeMarginMm: z.safeMarginMm,
            surcharge: z.surcharge,
            needsReview: z.needsReview,
          }))}
          meshes={{ all: report.success ? report.data.after.meshes : [], surfaces: report.success ? (report.data.after.uvSurfaces.length > 0 ? report.data.after.uvSurfaces : report.data.after.printZones) : [] }}
        />
      ) : null}

      {tab === "couleurs" ? (
        <ColorsEditor productId={product.id} colors={product.colors.map((c) => ({ id: c.id, name: c.name, hex: c.hex, isDefault: c.isDefault, inUse: c._count.mockups > 0 }))} />
      ) : null}

      {tab === "apercu" ? <AdminPreview productId={product.id} /> : null}
    </div>
  );
}

/** Le configurateur client, sur ce produit, même en brouillon : pour vérifier les zones avec un visuel test. */
async function AdminPreview({ productId }: { productId: string }) {
  const product = await getProductForAdmin(productId);
  if (!product?.modelUrl) return <p className="text-sm text-muted-foreground">Envoyez d&apos;abord un modèle 3D.</p>;
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        Ajoutez un logo de test sur chaque zone et vérifiez qu&apos;il apparaît au bon endroit, dans le bon sens, sur le modèle 3D. Rien n&apos;est enregistré.
      </p>
      <Configurator product={toConfiguratorProduct(product)} />
    </div>
  );
}
