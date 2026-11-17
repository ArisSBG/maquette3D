import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Configurator } from "@/features/configurator/configurator";
import { formatFcfa } from "@/lib/money";
import { getPublishedProduct, toConfiguratorProduct } from "@/server/queries/products";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublishedProduct(slug);
  if (!product) return { title: "Produit introuvable" };

  const description = product.description ?? `Personnalisez votre ${product.name.toLowerCase()} en 3D et demandez un devis à CHART.`;
  return {
    title: `${product.name} personnalisé`,
    description,
    alternates: { canonical: `/produit/${product.slug}` },
    openGraph: {
      title: `${product.name} personnalisé — CHART Studio 3D`,
      description,
      url: `/produit/${product.slug}`,
      type: "website",
      images: product.thumbnailUrl ? [{ url: product.thumbnailUrl }] : undefined,
    },
  };
}

export default async function ProductPage({ params }: Params) {
  const { slug } = await params;
  const product = await getPublishedProduct(slug);
  if (!product) notFound();

  const configuratorProduct = toConfiguratorProduct(product);

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 sm:py-8">
      <nav aria-label="Fil d'Ariane" className="mb-3 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/#catalogue" className="hover:text-chart-blue">
          Catalogue
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <span>{product.category.name}</span>
      </nav>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-2xl font-extrabold text-chart-blue sm:text-3xl">{product.name}</h1>
        <p className="text-sm text-muted-foreground">
          dès <span className="tabular font-bold text-chart-red">{formatFcfa(product.basePrice)}</span> / pièce · minimum {product.minQuantity}
        </p>
      </header>
      <Configurator product={configuratorProduct} />
    </div>
  );
}
