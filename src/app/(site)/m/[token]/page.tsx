import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronRight } from "lucide-react";
import { Configurator } from "@/features/configurator/configurator";
import { BRAND } from "@/lib/brand";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { MOCKUP_STATUS_LABELS } from "@/lib/schemas/enums";
import { currentGuestHash } from "@/server/guest";
import { loadSharedMockup } from "@/server/mockups";
import { toConfiguratorProduct } from "@/server/queries/products";

type Params = { params: Promise<{ token: string }> };

// Lien privé : pas d'indexation par les moteurs de recherche.
export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { token } = await params;
  const m = await loadSharedMockup(token, null);
  if (!m) return { title: "Maquette introuvable", robots: { index: false } };
  const title = `Maquette ${m.reference} — ${m.product.name}`;
  return {
    title,
    robots: { index: false, follow: false },
    openGraph: {
      title,
      description: `Maquette personnalisée réalisée avec ${BRAND.name}.`,
      url: `/m/${token}`,
      // Rendu de la maquette : vue avant filigranée (générée à l'export).
      images: m.views.FRONT ? [{ url: m.views.FRONT, width: 1600, height: 1600, alt: title }] : undefined,
    },
  };
}

export default async function SharedMockupPage({ params }: Params) {
  const { token } = await params;
  const m = await loadSharedMockup(token, await currentGuestHash());
  if (!m) notFound();

  if (!m.config || m.isLegacy) {
    // Maquettes importées de l'ancien site : positions non reproductibles, on montre les vues enregistrées.
    return (
      <div className="mx-auto max-w-3xl space-y-4 px-4 py-10">
        <h1 className="text-2xl font-extrabold text-brand">Maquette {m.reference}</h1>
        <p className="text-muted-foreground">Cette maquette a été créée sur l&apos;ancien éditeur. Vous pouvez en créer une nouvelle à partir du produit.</p>
        <Link href={`/produit/${m.product.slug}`} className="font-semibold text-brand underline">
          Personnaliser « {m.product.name} »
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1440px] px-4 py-5 sm:py-8">
      <nav aria-label="Fil d'Ariane" className="mb-3 flex items-center gap-1 text-sm text-muted-foreground">
        <Link href="/#catalogue" className="hover:text-brand">
          Catalogue
        </Link>
        <ChevronRight className="size-3.5" aria-hidden />
        <Link href={`/produit/${m.product.slug}`} className="hover:text-brand">
          {m.product.name}
        </Link>
      </nav>
      <header className="mb-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-1">
        <h1 className="text-2xl font-extrabold text-brand sm:text-3xl">
          Maquette <span className="tabular">{m.reference}</span>
        </h1>
        <p className="text-sm text-muted-foreground">
          {m.product.name} · {MOCKUP_STATUS_LABELS[m.status]}
          {FEATURES.pricing && m.indicativePrice != null ? (
            <>
              {" "}
              · <span className="tabular font-bold text-danger">{formatFcfa(m.indicativePrice)}</span>
            </>
          ) : null}
        </p>
      </header>
      <Configurator
        product={toConfiguratorProduct(m.product)}
        saved={{ mockup: { token: m.token, reference: m.reference, canEdit: m.canEdit }, config: m.config, uploads: m.uploads }}
      />
    </div>
  );
}
