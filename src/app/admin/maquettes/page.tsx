import type { Metadata } from "next";
import Link from "next/link";
import { ImageOff, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FEATURES } from "@/lib/features";
import { formatFcfa } from "@/lib/money";
import { MOCKUP_STATUS_LABELS, mockupStatusSchema, type MockupStatus } from "@/lib/schemas/enums";
import { cn } from "@/lib/utils";
import { requirePage } from "@/server/auth-guard";
import { listMockups } from "@/server/queries/admin-mockups";

export const metadata: Metadata = { title: "Maquettes clients" };

const STATUS_VARIANT: Record<MockupStatus, "muted" | "info" | "success"> = { DRAFT: "muted", EXPORTED: "info", DELIVERED: "success" };

const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Ouagadougou" });

export default async function MockupsPage({ searchParams }: { searchParams: Promise<{ q?: string; statut?: string; page?: string }> }) {
  await requirePage("mockup.view");
  const sp = await searchParams;
  const status = mockupStatusSchema.safeParse(sp.statut).success ? (sp.statut as MockupStatus) : undefined;
  const page = Math.max(1, Number(sp.page) || 1);
  const q = sp.q?.slice(0, 80);
  const { items, total, pages, counts } = await listMockups({ q, status, page });
  const all = Object.values(counts).reduce((a, b) => a + (b ?? 0), 0);

  const href = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams();
    const next = { q, statut: status, ...patch };
    for (const [k, v] of Object.entries(next)) if (v) p.set(k, String(v));
    const s = p.toString();
    return `/admin/maquettes${s ? `?${s}` : ""}`;
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-brand-900">Maquettes clients</h1>
        <p className="text-sm text-muted-foreground">Toutes les maquettes enregistrées par les clients : vues sans filigrane, logos originaux et détail de la personnalisation.</p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <nav aria-label="Filtrer par statut" className="flex flex-wrap gap-1 rounded-xl border bg-white p-1">
          {([undefined, "DRAFT", "EXPORTED", "DELIVERED"] as const).map((s) => (
            <Link
              key={s ?? "tous"}
              href={href({ statut: s, page: undefined })}
              aria-current={status === s ? "page" : undefined}
              className={cn("rounded-lg px-3 py-1.5 text-sm font-medium", status === s ? "bg-brand-50 text-brand" : "text-muted-foreground hover:text-foreground")}
            >
              {s ? MOCKUP_STATUS_LABELS[s] : "Toutes"} <span className="tabular text-xs opacity-70">{s ? (counts[s] ?? 0) : all}</span>
            </Link>
          ))}
        </nav>
        <form className="flex items-center gap-2" role="search">
          {status ? <input type="hidden" name="statut" value={status} /> : null}
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
            <Input name="q" defaultValue={q} placeholder="Référence MQ-, produit, client" aria-label="Rechercher une maquette" className="w-72 bg-white pl-9" />
          </div>
          <Button type="submit" variant="outline" className="bg-white">
            Rechercher
          </Button>
        </form>
      </div>

      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card p-10 text-center">
          <p className="font-semibold">{q || status ? "Aucune maquette ne correspond à ces critères." : "Aucune maquette enregistrée pour l'instant."}</p>
          <p className="mt-1 text-sm text-muted-foreground">Les maquettes apparaissent ici dès qu&apos;un client clique sur « Sauvegarder ».</p>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
          {items.map((m) => (
            <li key={m.id}>
              <Link
                href={`/admin/maquettes/${m.id}`}
                className="group block overflow-hidden rounded-2xl border bg-card transition hover:border-brand/40 hover:shadow-md focus-visible:ring-[3px] focus-visible:ring-ring/40 focus-visible:outline-none"
              >
                <div className="relative grid aspect-[4/3] place-items-center bg-muted">
                  {m.thumbnail ? (
                    // eslint-disable-next-line @next/next/no-img-element -- URL signée du stockage privé
                    <img src={m.thumbnail} alt={`Vue avant de ${m.reference}`} className="size-full object-cover" loading="lazy" />
                  ) : (
                    <span className="flex flex-col items-center gap-1 text-xs text-muted-foreground">
                      <ImageOff className="size-6" aria-hidden /> Vues pas encore exportées
                    </span>
                  )}
                  <Badge variant={STATUS_VARIANT[m.status]} className="absolute top-2 left-2">
                    {MOCKUP_STATUS_LABELS[m.status]}
                  </Badge>
                </div>
                <div className="space-y-1 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <p className="tabular font-semibold text-brand-900">{m.reference}</p>
                    {FEATURES.pricing && m.indicativePrice != null ? <p className="tabular text-sm font-semibold">{formatFcfa(m.indicativePrice)}</p> : null}
                  </div>
                  <p className="truncate text-sm text-muted-foreground">
                    {m.product.name}
                    {m.color ? ` · ${m.color.name}` : ""} · {m.quantity} pièce{m.quantity > 1 ? "s" : ""}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {dateFmt.format(m.updatedAt)} · {m._count.uploads} logo{m._count.uploads > 1 ? "s" : ""}
                    {m._count.quotes > 0 ? ` · ${m._count.quotes} demande${m._count.quotes > 1 ? "s" : ""}` : ""}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-center gap-2 text-sm">
          {page > 1 ? (
            <Link className="rounded-lg border bg-white px-3 py-1.5" href={href({ page: String(page - 1) })}>
              Précédente
            </Link>
          ) : null}
          <span className="tabular text-muted-foreground">
            Page {page} / {pages} · {total} maquette{total > 1 ? "s" : ""}
          </span>
          {page < pages ? (
            <Link className="rounded-lg border bg-white px-3 py-1.5" href={href({ page: String(page + 1) })}>
              Suivante
            </Link>
          ) : null}
        </nav>
      ) : null}
    </div>
  );
}
