import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft, Download, ExternalLink, FileArchive, ImageOff, Type, Image as ImageIcon } from "lucide-react";
import { MockupStatusSelect } from "@/components/admin/mockup-status-select";
import { Button } from "@/components/ui/button";
import { Configurator } from "@/features/configurator/configurator";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { QUOTE_STATUS_LABELS, VIEW_ANGLE_LABELS } from "@/lib/schemas/enums";
import { requirePage } from "@/server/auth-guard";
import { getMockupForAdmin } from "@/server/queries/admin-mockups";
import { getProductForAdmin, toConfiguratorProduct } from "@/server/queries/products";

export const metadata: Metadata = { title: "Maquette client" };

const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "long", timeStyle: "short", timeZone: "Africa/Ouagadougou" });
const ko = (bytes: number) => `${new Intl.NumberFormat("fr-FR").format(Math.max(1, Math.round(bytes / 1024)))} Ko`;

export default async function MockupAdminPage({ params }: { params: Promise<{ id: string }> }) {
  await requirePage("mockup.view");
  const { id } = await params;
  const m = await getMockupForAdmin(id);
  if (!m) notFound();
  const product = await getProductForAdmin(m.productId);
  const download = (q: string) => `/api/admin/mockups/${m.id}/download?${q}`;
  const hasFiles = m.cleanViews.length > 0 || m.uploads.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link href="/admin/maquettes" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-brand">
            <ChevronLeft className="size-4" aria-hidden /> Maquettes clients
          </Link>
          <h1 className="tabular mt-1 text-2xl font-semibold text-brand-900">{m.reference}</h1>
          <p className="text-sm text-muted-foreground">
            {m.product.name} · créée le {dateFmt.format(m.createdAt)}
            {m.updatedAt.getTime() !== m.createdAt.getTime() ? ` · modifiée le ${dateFmt.format(m.updatedAt)}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <MockupStatusSelect mockupId={m.id} status={m.status} />
          <Button asChild variant="outline" className="bg-white">
            <Link href={`/m/${m.publicToken}`} target="_blank">
              Lien client <ExternalLink aria-hidden />
            </Link>
          </Button>
          {hasFiles ? (
            <Button asChild>
              <a href={download("contenu=tout")}>
                <FileArchive aria-hidden /> Tout télécharger (ZIP)
              </a>
            </Button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="space-y-6">
          {/* Vues sans filigrane */}
          <section className="rounded-2xl border bg-card p-4" aria-labelledby="views-title">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="views-title" className="font-semibold">
                Vues sans filigrane
              </h2>
              {m.cleanViews.length > 0 ? (
                <Button asChild variant="outline" size="sm">
                  <a href={download("contenu=vues")}>
                    <Download aria-hidden /> Les 4 vues (ZIP)
                  </a>
                </Button>
              ) : null}
            </div>
            {m.cleanViews.length === 0 ? (
              <p className="flex items-center gap-2 rounded-xl bg-muted px-3 py-4 text-sm text-muted-foreground">
                <ImageOff className="size-4" aria-hidden /> Le client n&apos;a pas encore exporté ses vues. Le détail et l&apos;aperçu 3D ci-dessous montrent sa maquette.
              </p>
            ) : (
              <ul className="grid grid-cols-2 gap-3 md:grid-cols-4">
                {m.cleanViews.map((v) => (
                  <li key={v.angle} className="space-y-1.5">
                    <a href={download(`fichier=${v.assetId}`)} className="block overflow-hidden rounded-xl border bg-muted" title="Télécharger cette vue">
                      {/* eslint-disable-next-line @next/next/no-img-element -- URL signée du stockage privé */}
                      <img src={v.url} alt={`Vue ${VIEW_ANGLE_LABELS[v.angle].toLowerCase()}`} className="aspect-square w-full object-cover" />
                    </a>
                    <p className="text-xs text-muted-foreground">
                      {VIEW_ANGLE_LABELS[v.angle]} · {ko(v.bytes)}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>

        </div>

        <aside className="space-y-6">
          {/* Logos originaux */}
          <section className="rounded-2xl border bg-card p-4" aria-labelledby="logos-title">
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 id="logos-title" className="font-semibold">
                Fichiers du client
              </h2>
              {m.uploads.length > 1 ? (
                <Button asChild variant="outline" size="sm">
                  <a href={download("contenu=logos")}>
                    <Download aria-hidden /> ZIP
                  </a>
                </Button>
              ) : null}
            </div>
            {m.uploads.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun logo : la maquette ne contient que du texte.</p>
            ) : (
              <ul className="space-y-2">
                {m.uploads.map((u) => (
                  <li key={u.id} className="flex items-center gap-3 rounded-xl border p-2">
                    <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-[repeating-conic-gradient(#eceef2_0_25%,#fff_0_50%)] bg-[length:10px_10px]">
                      {/* eslint-disable-next-line @next/next/no-img-element -- URL signée du stockage privé */}
                      {u.previewUrl ? <img src={u.previewUrl} alt="" className="max-h-full max-w-full object-contain" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{u.name}</span>
                      <span className="tabular block text-xs text-muted-foreground">
                        {u.mime.replace("image/", "").toUpperCase()} · {ko(u.bytes)}
                        {u.width && u.height ? ` · ${u.width} × ${u.height} px` : ""}
                      </span>
                    </span>
                    <a
                      href={download(`contenu=logos&fichier=${encodeURIComponent(u.assetId)}`)}
                      className="grid size-9 place-items-center rounded-lg text-brand-900 hover:bg-muted"
                      aria-label={`Télécharger ${u.name}`}
                      title="Télécharger l'original"
                    >
                      <Download className="size-4" aria-hidden />
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Détail de la personnalisation */}
          <section className="space-y-3 rounded-2xl border bg-card p-4 text-sm" aria-labelledby="detail-title">
            <h2 id="detail-title" className="font-semibold">
              Détail
            </h2>
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5">
              <dt className="text-muted-foreground">Produit</dt>
              <dd className="font-medium">{m.product.name}</dd>
              <dt className="text-muted-foreground">Couleur</dt>
              <dd className="flex items-center gap-2 font-medium">
                {m.color ? <span className="size-4 rounded-full border" style={{ backgroundColor: m.color.hex }} aria-hidden /> : null}
                {m.color?.name ?? "—"}
              </dd>
              {m.options.map((o) => (
                <div key={o.label} className="contents">
                  <dt className="text-muted-foreground">{o.label}</dt>
                  <dd className="font-medium">{o.value}</dd>
                </div>
              ))}
              <dt className="text-muted-foreground">Quantité</dt>
              <dd className="tabular font-medium">{m.quantity}</dd>
              {FEATURES.pricing ? (
                <>
                  <dt className="text-muted-foreground">Prix indicatif</dt>
                  <dd className="tabular font-medium">{m.indicativePrice != null ? formatFcfa(m.indicativePrice) : "—"}</dd>
                </>
              ) : null}
              {m.customerName ? (
                <>
                  <dt className="text-muted-foreground">Client</dt>
                  <dd className="font-medium">
                    {m.customerName}
                    {m.customerEmail ? ` · ${m.customerEmail}` : ""}
                  </dd>
                </>
              ) : null}
            </dl>
            <div>
              <h3 className="mb-1.5 font-medium">Éléments posés ({m.elements.length})</h3>
              {m.elements.length === 0 ? (
                <p className="text-muted-foreground">Aucun.</p>
              ) : (
                <ul className="space-y-1">
                  {m.elements.map((e, i) => (
                    <li key={i} className="flex items-start gap-2">
                      {e.kind === "text" ? <Type className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden /> : <ImageIcon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />}
                      <span>
                        <span className="text-muted-foreground">{e.zone} · </span>
                        {e.label}
                        {e.rotation ? ` · ${e.rotation}°` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {FEATURES.quotes && m.quotes.length > 0 ? (
              <div>
                <h3 className="mb-1.5 font-medium">Demandes liées</h3>
                <ul className="space-y-1">
                  {m.quotes.map((q) => (
                    <li key={q.id}>
                      {QUOTE_STATUS_LABELS[q.status]} · {q.channel === "WHATSAPP" ? "WhatsApp" : "site"} · {dateFmt.format(q.createdAt)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        </aside>
      </div>

      {/* Aperçu 3D interactif de la maquette, en pleine largeur */}
      {product?.modelUrl && m.config ? (
        <section aria-labelledby="preview-title" className="space-y-2">
          <h2 id="preview-title" className="font-semibold">
            Maquette en 3D
          </h2>
          <p className="text-sm text-muted-foreground">La maquette telle que le client l&apos;a composée : tournez le produit, zoomez sur le patron. Rien de ce que vous faites ici ne modifie sa maquette.</p>
          <Configurator
                review
            product={toConfiguratorProduct(product)}
            saved={{
              mockup: { token: m.publicToken, reference: m.reference, canEdit: false },
              config: m.config,
              uploads: Object.fromEntries(m.uploads.flatMap((u) => (u.editorUrl ? [[u.id, u.editorUrl]] : []))),
            }}
          />
        </section>
      ) : null}
    </div>
  );
}
