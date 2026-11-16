import type { Metadata } from "next";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { formatFcfa } from "@/lib/money";
import { QUOTE_CHANNEL_LABELS, QUOTE_STATUS_LABELS, QUOTE_STATUS_ORDER, type QuoteStatus } from "@/lib/schemas/enums";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Tableau de bord" };

const STATUS_BADGE: Record<QuoteStatus, "info" | "warning" | "default" | "success" | "destructive" | "muted"> = {
  NEW: "info",
  IN_PROGRESS: "warning",
  QUOTE_SENT: "default",
  ACCEPTED: "success",
  REJECTED: "destructive",
  DELIVERED: "muted",
};

async function getStats() {
  const [byStatus, mockupCount, mockupsWithQuote, topProducts, recentQuotes] = await Promise.all([
    db.quoteRequest.groupBy({ by: ["status"], _count: { _all: true } }),
    db.mockup.count(),
    db.mockup.count({ where: { quotes: { some: {} } } }),
    db.product.findMany({
      where: { mockups: { some: {} } },
      select: { id: true, name: true, _count: { select: { mockups: true } } },
      orderBy: { mockups: { _count: "desc" } },
      take: 5,
    }),
    db.quoteRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 6,
      select: {
        id: true,
        name: true,
        phone: true,
        status: true,
        channel: true,
        indicativePrice: true,
        createdAt: true,
        mockup: { select: { reference: true } },
      },
    }),
  ]);

  const counts = Object.fromEntries(QUOTE_STATUS_ORDER.map((s) => [s, 0])) as Record<QuoteStatus, number>;
  for (const row of byStatus) counts[row.status] = row._count._all;
  const conversion = mockupCount > 0 ? Math.round((mockupsWithQuote / mockupCount) * 100) : 0;
  return { counts, mockupCount, mockupsWithQuote, conversion, topProducts, recentQuotes };
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Ouagadougou" });

export default async function DashboardPage() {
  const user = await requirePage("dashboard.view");
  const { counts, mockupCount, mockupsWithQuote, conversion, topProducts, recentQuotes } = await getStats();

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-chart-blue">Bonjour {user.name.split(" ")[0]}</h1>
        <p className="text-sm text-muted-foreground">Vue d&apos;ensemble des maquettes et des demandes de devis.</p>
      </div>

      <section aria-labelledby="quotes-by-status">
        <h2 id="quotes-by-status" className="mb-3 text-sm font-bold tracking-wider text-muted-foreground uppercase">
          Devis par statut
        </h2>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
          {QUOTE_STATUS_ORDER.map((status) => (
            <li key={status} className="rounded-xl border bg-card p-4">
              <Badge variant={STATUS_BADGE[status]}>{QUOTE_STATUS_LABELS[status]}</Badge>
              <p className="tabular mt-3 text-3xl font-extrabold">{counts[status]}</p>
            </li>
          ))}
        </ul>
      </section>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <CardHeader>
            <CardTitle>Conversion maquette → devis</CardTitle>
            <CardDescription>Maquettes ayant donné lieu à au moins une demande.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="tabular text-4xl font-extrabold text-chart-blue">{conversion} %</p>
            <div className="h-2 overflow-hidden rounded-full bg-muted" role="presentation">
              <div className="h-full rounded-full bg-chart-yellow" style={{ width: `${conversion}%` }} />
            </div>
            <p className="tabular text-sm text-muted-foreground">
              {mockupsWithQuote} sur {mockupCount} maquette{mockupCount > 1 ? "s" : ""}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Produits populaires</CardTitle>
            <CardDescription>Par nombre de maquettes créées.</CardDescription>
          </CardHeader>
          <CardContent>
            {topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune maquette pour le moment.</p>
            ) : (
              <ol className="space-y-2">
                {topProducts.map((p, i) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 text-sm">
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="tabular w-4 text-muted-foreground">{i + 1}</span>
                      <span className="truncate font-semibold">{p.name}</span>
                    </span>
                    <span className="tabular font-bold">{p._count.mockups}</span>
                  </li>
                ))}
              </ol>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Dernières demandes</CardTitle>
            <CardDescription>Site web et WhatsApp.</CardDescription>
          </CardHeader>
          <CardContent>
            {recentQuotes.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune demande pour le moment.</p>
            ) : (
              <ul className="divide-y">
                {recentQuotes.map((q) => (
                  <li key={q.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                    <div className="min-w-0">
                      <p className="truncate font-semibold">{q.name ?? q.phone ?? "Client WhatsApp"}</p>
                      <p className="text-xs text-muted-foreground">
                        {q.mockup?.reference ?? "—"} · {QUOTE_CHANNEL_LABELS[q.channel]} · {dateFmt.format(q.createdAt)}
                      </p>
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant={STATUS_BADGE[q.status]}>{QUOTE_STATUS_LABELS[q.status]}</Badge>
                      {q.indicativePrice != null ? (
                        <span className="tabular text-xs font-semibold">{formatFcfa(q.indicativePrice)}</span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
