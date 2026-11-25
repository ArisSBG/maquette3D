import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Configurator } from "@/features/configurator/configurator";
import { BRAND } from "@/lib/brand";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { getPublishedProduct, toConfiguratorProduct } from "@/server/queries/products";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const product = await getPublishedProduct(slug);
  if (!product) return { title: "Produit introuvable" };

  const description = product.description ?? `Personnalisez votre ${product.name.toLowerCase()} en 3D et partagez votre maquette.`;
  return {
    title: `${product.name} personnalisé`,
    description,
    alternates: { canonical: `/produit/${product.slug}` },
    openGraph: {
      title: `${product.name} personnalisé — ${BRAND.name}`,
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
    <div className="mx-auto max-w-[1600px] px-4 py-4">
      <nav aria-label="Fil d'Ariane" className="mb-1 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/#catalogue" className="hover:text-brand">
          Catalogue
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <span>{product.category.name}</span>
      </nav>
      <header className="mb-4 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-xl font-semibold text-brand-900 sm:text-2xl">{product.name}</h1>
        {FEATURES.pricing ? (
          <p className="text-sm text-muted-foreground">
            dès <span className="tabular font-bold text-danger">{formatFcfa(product.basePrice)}</span> / pièce · minimum {product.minQuantity}
          </p>
        ) : null}
      </header>
      <Configurator product={configuratorProduct} />
    </div>
  );
}
