import Link from "next/link";
import { ArrowRight, Box, MessageCircle, MousePointerClick, Palette, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { db } from "@/server/db";
import { publicUrl } from "@/server/storage";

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
      description: true,
      products: {
        where: { status: "PUBLISHED" },
        orderBy: [{ sortOrder: "asc" }, { name: "asc" }],
        select: { id: true, name: true, slug: true, basePrice: true, minQuantity: true, thumbnailAsset: { select: { key: true } } },
      },
    },
  });
}

const STEPS = [
  { icon: MousePointerClick, title: "Choisissez un produit", text: "T-shirt, mug, carte de visite, kakémono…" },
  { icon: Upload, title: "Placez votre visuel", text: "PNG, JPG ou SVG, posé sur le patron du produit à l'échelle réelle." },
  { icon: Palette, title: "Couleurs et options", text: "Choisissez la couleur du support et voyez le rendu aussitôt." },
  { icon: MessageCircle, title: "Téléchargez ou partagez", text: "Les 4 vues en images, ou le lien de la maquette avec sa référence." },
] as const;

export default async function HomePage() {
  const categories = await getCatalogue();

  return (
    <>
      <section className="bg-muted">
        <div className="mx-auto grid max-w-6xl gap-10 px-4 py-12 sm:py-16 md:grid-cols-[1.1fr_1fr] md:items-center">
          <div className="space-y-6">
            <h1 className="text-3xl leading-[1.15] font-semibold tracking-tight text-balance text-brand-900 sm:text-5xl">
              Posez votre logo sur le patron, voyez-le aussitôt sur le produit en 3D.
            </h1>
            <p className="max-w-xl text-base text-muted-foreground sm:text-lg">
              T-shirts, mugs, cartes de visite… Importez votre visuel, placez-le à l&apos;échelle réelle, tournez le produit,
              puis téléchargez vos vues ou partagez le lien. Sans créer de compte.
            </p>
            <div className="flex flex-wrap gap-3">
              <Button asChild size="lg">
                <Link href="/#catalogue">
                  Choisir un produit <ArrowRight aria-hidden />
                </Link>
              </Button>
              <Button asChild variant="outline" size="lg" className="bg-white">
                <Link href="/#comment-ca-marche">Comment ça marche</Link>
              </Button>
            </div>
          </div>
          <HeroVisual />
        </div>
      </section>

      <section id="catalogue" className="mx-auto max-w-6xl scroll-mt-20 px-4 py-14">
        <div className="mb-8">
          <h2 className="text-2xl font-extrabold text-brand sm:text-3xl">Catalogue</h2>
          <p className="mt-1 text-muted-foreground">Choisissez le support à personnaliser.</p>
        </div>

        {categories.length === 0 ? (
          <p className="rounded-xl border border-dashed p-8 text-center text-muted-foreground">
            Aucun produit publié pour le moment.
          </p>
        ) : (
          <div className="space-y-10">
            {categories.length > 1 ? (
              <nav aria-label="Catégories" className="-mt-4 flex flex-wrap gap-2">
                {categories.map((cat) => (
                  <a key={cat.id} href={`#cat-${cat.slug}`} className="rounded-full border bg-white px-3 py-1.5 text-sm font-medium hover:border-brand/40 hover:text-brand">
                    {cat.name}
                  </a>
                ))}
              </nav>
            ) : null}
            {categories.map((cat) => (
              <div key={cat.id}>
                <div className="mb-4">
                  <h3 id={`cat-${cat.slug}`} className="scroll-mt-24 text-sm font-bold tracking-wider text-muted-foreground uppercase">{cat.name}</h3>
                  {cat.description ? <p className="mt-0.5 text-sm text-muted-foreground">{cat.description}</p> : null}
                </div>
                <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                  {cat.products.map((p) => (
                    <li key={p.id}>
                      <Link
                        href={`/produit/${p.slug}`}
                        className="group block overflow-hidden rounded-xl border bg-card transition hover:-translate-y-0.5 hover:border-brand/30 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
                      >
                        <div className="relative grid aspect-square place-items-center bg-gradient-to-br from-brand-50 to-white">
                          {p.thumbnailAsset ? (
                            // eslint-disable-next-line @next/next/no-img-element -- image du bucket public, déjà optimisée
                            <img src={publicUrl(p.thumbnailAsset.key)} alt="" loading="lazy" className="absolute inset-0 size-full object-cover transition group-hover:scale-105" />
                          ) : (
                            <Box className="size-12 text-brand/25 transition group-hover:scale-110 group-hover:text-brand/40" aria-hidden />
                          )}
                          <span className="absolute top-2 left-2 rounded-sm bg-white/90 px-1.5 py-0.5 text-[10px] font-bold tracking-wide text-brand uppercase">
                            3D
                          </span>
                        </div>
                        <div className="space-y-1 p-3">
                          <p className="line-clamp-1 font-bold">{p.name}</p>
                          {FEATURES.pricing ? (
                            <p className="text-xs text-muted-foreground">
                              dès <span className="tabular font-bold text-danger">{formatFcfa(p.basePrice)}</span>
                              {p.minQuantity > 1 ? ` · min. ${p.minQuantity}` : ""}
                            </p>
                          ) : null}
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
          <h2 className="mb-8 text-2xl font-extrabold text-brand sm:text-3xl">Comment ça marche</h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.map((step, i) => (
              <li key={step.title} className="relative rounded-xl border bg-card p-5">
                <span className="tabular absolute top-4 right-4 text-3xl font-extrabold text-select/80">{i + 1}</span>
                <step.icon className="mb-3 size-6 text-brand" aria-hidden />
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

/**
 * Visuel statique (SVG léger, aucun WebGL sur l'accueil) : les pièces du patron à plat,
 * le logo posé sur le devant, et le produit fini à côté.
 */
function HeroVisual() {
  return (
    <div className="relative mx-auto w-full max-w-md" aria-hidden>
      <svg viewBox="0 0 420 300" className="w-full">
        <rect x="0" y="0" width="420" height="300" rx="20" fill="#fff" />
        <g fill="#fff" stroke="#c9ccd6" strokeWidth="1.5">
          <path d="M30 70 L62 52 Q85 70 108 52 L140 70 L132 100 L132 250 L38 250 L38 100 Z" />
          <path d="M152 70 L184 52 Q207 62 230 52 L262 70 L254 100 L254 250 L160 250 L160 100 Z" />
          <path d="M282 120 Q320 92 358 120 L366 170 L274 170 Z" />
          <path d="M282 190 Q320 162 358 190 L366 240 L274 240 Z" />
        </g>
        <circle cx="85" cy="140" r="28" fill="#6c47ff" />
        <text x="85" y="145" textAnchor="middle" fontSize="13" fontWeight="700" fill="#fff">LOGO</text>
        <rect x="53" y="108" width="64" height="64" fill="none" stroke="#2f7bff" strokeWidth="1.5" />
        <g fill="#fff" stroke="#2f7bff" strokeWidth="1.5">
          <circle cx="53" cy="108" r="3.5" /><circle cx="117" cy="108" r="3.5" /><circle cx="53" cy="172" r="3.5" /><circle cx="117" cy="172" r="3.5" />
        </g>
      </svg>
      <div className="absolute -right-3 -bottom-6 w-40 rounded-2xl border bg-white p-2 shadow-lg sm:w-48">
        <svg viewBox="0 0 160 150" className="w-full">
          <defs>
            <linearGradient id="tee" x1="0" x2="1" y1="0" y2="1">
              <stop offset="0" stopColor="#ffffff" />
              <stop offset="1" stopColor="#d9dce4" />
            </linearGradient>
          </defs>
          <rect width="160" height="150" rx="12" fill="#f2f3f5" />
          <path d="M54 22 L30 34 L16 62 L35 72 L44 60 L44 138 L116 138 L116 60 L125 72 L144 62 L130 34 L106 22 C102 33 92 39 80 39 C68 39 58 33 54 22 Z" fill="url(#tee)" stroke="#c9ccd6" />
          <circle cx="80" cy="78" r="15" fill="#6c47ff" />
          <text x="80" y="81" textAnchor="middle" fontSize="7" fontWeight="700" fill="#fff">LOGO</text>
          <text x="146" y="18" textAnchor="end" fontSize="10" fontWeight="700" fill="#1d1a39">3D</text>
        </svg>
      </div>
    </div>
  );
}
