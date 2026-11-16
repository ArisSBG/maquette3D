import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight, Ruler } from "lucide-react";
import { formatFcfa } from "@/lib/money";
import { getPublishedProduct } from "@/server/queries/products";
import { ProductStage } from "./product-stage";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublishedProduct(slug);
  if (!product) return { title: "Produit introuvable" };

  const description =
    product.description ?? `Personnalisez votre ${product.name.toLowerCase()} en 3D et demandez un devis à CHART.`;
  return {
    title: `${product.name} personnalisé`,
    description,
    alternates: { canonical: `/produit/${product.slug}` },
    openGraph: {
      title: `${product.name} personnalisé — CHART Studio 3D`,
      description,
      url: `/produit/${product.slug}`,
      type: "website",
      // Le rendu de la maquette (image OG générée) arrive avec l'export des vues, à l'étape 4.
      images: product.thumbnailUrl ? [{ url: product.thumbnailUrl }] : undefined,
    },
  };
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const product = await getPublishedProduct(slug);
  if (!product) notFound();

  return (
    <div className="mx-auto max-w-6xl px-4 py-6 sm:py-10">
      <nav aria-label="Fil d'Ariane" className="mb-4 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/#catalogue" className="hover:text-chart-blue">
          Catalogue
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <span>{product.category.name}</span>
        <ChevronRight className="size-3.5" aria-hidden />
        <span className="font-semibold text-foreground">{product.name}</span>
      </nav>

      <div className="grid gap-8 lg:grid-cols-[1.35fr_1fr]">
        <ProductStage
          slug={product.slug}
          name={product.name}
          modelUrl={product.modelUrl}
          thumbnailUrl={product.thumbnailUrl}
          colors={product.colors}
        />

        <div className="space-y-6">
          <div className="space-y-2">
            <h1 className="text-2xl font-extrabold text-chart-blue sm:text-3xl">{product.name}</h1>
            {product.description ? <p className="text-muted-foreground">{product.description}</p> : null}
          </div>

          <div className="rounded-xl border bg-card p-4">
            <p className="text-xs font-bold tracking-wider text-muted-foreground uppercase">Prix indicatif</p>
            <p className="mt-1">
              <span className="text-sm text-muted-foreground">à partir de </span>
              <span className="tabular text-2xl font-extrabold text-chart-red">{formatFcfa(product.basePrice)}</span>
              <span className="text-sm text-muted-foreground"> / pièce</span>
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              Quantité minimale : <span className="tabular font-semibold text-foreground">{product.minQuantity}</span>
            </p>
          </div>

          {product.zones.length > 0 ? (
            <section aria-labelledby="zones-title">
              <h2 id="zones-title" className="mb-2 flex items-center gap-2 text-sm font-bold">
                <Ruler className="size-4 text-chart-blue" aria-hidden /> Zones d&apos;impression
              </h2>
              <ul className="divide-y rounded-xl border bg-card">
                {product.zones.map((zone) => (
                  <li key={zone.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                    <span className="font-semibold">{zone.name}</span>
                    <span className="tabular text-right text-muted-foreground">
                      {Math.round(zone.widthMm)} × {Math.round(zone.heightMm)} mm
                      {zone.surcharge > 0 ? <span className="block text-xs">+ {formatFcfa(zone.surcharge)} / pièce</span> : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {product.options.length > 0 ? (
            <section aria-labelledby="options-title">
              <h2 id="options-title" className="mb-2 text-sm font-bold">
                Options
              </h2>
              <dl className="space-y-2 text-sm">
                {product.options.map((option) => (
                  <div key={option.id} className="flex flex-wrap items-baseline gap-x-2">
                    <dt className="font-semibold">{option.label} :</dt>
                    <dd className="text-muted-foreground">{option.values.map((v) => v.label).join(" · ")}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}

          <p className="rounded-xl bg-chart-yellow-100 px-4 py-3 text-sm text-amber-900">
            L&apos;ajout de logos et de textes, le prix en direct et la demande de devis arrivent dans la prochaine étape.
          </p>
        </div>
      </div>
    </div>
  );
}
