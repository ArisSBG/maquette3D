import Link from "next/link";
import { ArrowRight, Box, MessageCircle, MousePointerClick, Palette, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatFcfa } from "@/lib/money";
import { db } from "@/server/db";

// Le catalogue change quand l'admin publie un produit : rendu à la demande.
export const dynamic = "force-dynamic";

async function getCatalogue() {
  return db.productCategory.findMany({
    where: { active: true, products: { some: { status: "PUBLISHED" } } },
    orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      slug: true,
      products: {
        where: { status: "PUBLISHED" },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true, basePrice: true, minQuantity: true },
      },
    },
  });
}

const STEPS = [
  { icon: MousePointerClick, title: "Choisissez un produit", text: "T-shirt, mug, carte de visite, kakémono…" },
  { icon: Upload, title: "Ajoutez votre logo", text: "PNG, JPG, SVG ou PDF, placé directement sur le modèle 3D." },
  { icon: Palette, title: "Couleurs et options", text: "Le prix indicatif se met à jour en direct." },
  { icon: MessageCircle, title: "Devis ou WhatsApp", text: "Envoyez votre maquette avec sa référence MQ-." },
] as const;

export default async function HomePage() {
  const categories = await getCatalogue();

  return (
    <>
      <section className="relative overflow-hidden bg-chart-blue text-white">
        <div className="crop-marks pointer-events-none absolute inset-0" aria-hidden />
        <div className="relative mx-auto grid max-w-6xl gap-10 px-4 py-14 sm:py-20 md:grid-cols-[1.2fr_1fr] md:items-center">
          <div className="space-y-6">
            <p className="inline-flex items-center gap-2 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold tracking-wider text-chart-yellow uppercase">
              <Box className="size-3.5" aria-hidden /> Maquettes 3D en ligne
            </p>
            <h1 className="text-3xl leading-tight font-extrabold text-balance sm:text-5xl">
              Voyez votre logo sur le produit <span className="text-chart-yellow">avant</span> de l&apos;imprimer.
            </h1>
            <p className="max-w-xl text-base text-white/80 sm:text-lg">
              Placez vos logos et textes sur nos produits en 3D, obtenez un prix indicatif en FCFA et envoyez votre
              demande à l&apos;équipe CHART. Sans créer de compte.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild variant="cta" size="lg">
                <Link href="/#catalogue">
                  Commencer <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button
                asChild
                variant="outline"
                size="lg"
                className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white"
              >
                <Link href="/#comment-ca-marche">Comment ça marche</Link>
              </Button>
            </div>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section id="catalogue" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <div className="mb-8">
          <h2 className="text-2xl font-extrabold text-chart-blue sm:text-3xl">Catalogue</h2>
          <p className="mt-1 text-muted-foreground">Choisissez le support à personnaliser.</p>
        </div>

        {categories.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            Aucun produit publié pour le moment.
          </p>
        ) : (
          <div className="space-y-10">
            {categories.map((cat) => (
              <div key={cat.id}>
                <h3 className="mb-4 text-sm font-bold tracking-wider text-muted-foreground uppercase">{cat.name}</h3>
                <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {cat.products.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/produit/${p.slug}`}
                        className="group block overflow-hidden rounded-xl border bg-card transition hover:-translate-y-0.5 hover:border-chart-blue/30 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                      >
                        <div className="relative grid aspect-square place-items-center bg-gradient-to-br from-chart-blue-50 to-white">
                          <Box
                            className="size-12 text-chart-blue/25 transition group-hover:scale-110 group-hover:text-chart-blue/40"
                            aria-hidden
                          />
                          <span className="absolute top-2 left-2 rounded-sm bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-chart-blue uppercase">
                            3D
                          </span>
                        </div>
                        <div className="space-y-1 p-3">
                          <p className="line-clamp-1 font-bold">{p.name}</p>
                          <p className="text-xs text-muted-foreground">
                            dès <span className="tabular font-bold text-chart-red">{formatFcfa(p.basePrice)}</span>
                            {p.minQuantity > 1 ? ` · min. ${p.minQuantity}` : ""}
                          </p>
                        </div>
                      </Link>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      <section id="comment-ca-marche" className="scroll-mt-20 bg-muted/60">
        <div className="mx-auto max-w-6xl px-4 py-14">
          <h2 className="mb-8 text-2xl font-extrabold text-chart-blue sm:text-3xl">Comment ça marche</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="relative rounded-xl border bg-card p-5">
                <span className="tabular absolute top-4 right-4 text-3xl font-extrabold text-chart-yellow/80">{i + 1}</span>
                <step.icon className="mb-3 size-6 text-chart-blue" aria-hidden />
                <p className="font-bold">{step.title}</p>
                <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </>
  );
}

/** Visuel statique (SVG léger) : aucun WebGL sur l'accueil, pour rester rapide en 3G. */
function HeroVisual() {
  return (
    <div className="relative mx-auto hidden w-full max-w-sm md:block" aria-hidden>
      <svg viewBox="0 0 320 320" className="w-full drop-shadow-2xl">
        <defs>
          <linearGradient id="shirt" x1="0" x2="1" y1="0" y2="1">
            <stop offset="0" stopColor="#ffffff" />
            <stop offset="1" stopColor="#dfe6f2" />
          </linearGradient>
        </defs>
        <path
          d="M108 40 L60 64 L28 120 L66 140 L84 116 L84 290 L236 290 L236 116 L254 140 L292 120 L260 64 L212 40 C204 62 184 74 160 74 C136 74 116 62 108 40 Z"
          fill="url(#shirt)"
          stroke="rgba(255,255,255,.6)"
          strokeWidth="2"
        />
        <rect x="118" y="120" width="84" height="84" rx="4" fill="none" stroke="#F9C918" strokeWidth="2" strokeDasharray="6 5" />
        <text x="160" y="170" textAnchor="middle" fontWeight="800" fontSize="22" fill="#002B6A" letterSpacing="3">
          CHART
        </text>
        <path
          d="M110 112 v-10 M110 112 h-10 M210 112 v-10 M210 112 h10 M110 212 v10 M110 212 h-10 M210 212 v10 M210 212 h10"
          stroke="#F9C918"
          strokeWidth="2"
        />
      </svg>
    </div>
  );
}
