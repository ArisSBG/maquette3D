import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MOCKUP_STATUS_LABELS, type MockupStatus } from "@/lib/schemas/enums";
import { requirePage } from "@/server/auth-guard";
import { db } from "@/server/db";

export const metadata: Metadata = { title: "Tableau de bord" };

const STATUSES: MockupStatus[] = ["DRAFT", "EXPORTED", "DELIVERED"];
const STATUS_BADGE: Record<MockupStatus, "muted" | "info" | "success"> = { DRAFT: "muted", EXPORTED: "info", DELIVERED: "success" };

async function getStats() {
  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000);
  const [byStatus, lastWeek, products, topProducts, recent] = await Promise.all([
    db.mockup.groupBy({ by: ["status"], _count: { _all: true } }),
    db.mockup.count({ where: { createdAt: { gte: weekAgo } } }),
    db.product.groupBy({ by: ["status"], _count: { _all: true } }),
    db.product.findMany({
      where: { mockups: { some: {} } },
      select: { id: true, name: true, _count: { select: { mockups: true } } },
      orderBy: { mockups: { _count: "desc" } },
      take: 5,
    }),
    db.mockup.findMany({
      orderBy: { updatedAt: "desc" },
      take: 6,
      select: { id: true, reference: true, status: true, updatedAt: true, product: { select: { name: true } } },
    }),
  ]);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, 0])) as Record<MockupStatus, number>;
  for (const row of byStatus) counts[row.status] = row._count._all;
  const published = products.find((p) => p.status === "PUBLISHED")?._count._all ?? 0;
  const totalProducts = products.reduce((a, p) => a + p._count._all, 0);
  return { counts, total: Object.values(counts).reduce((a, b) => a + b, 0), lastWeek, published, totalProducts, topProducts, recent };
}

const dateFmt = new Intl.DateTimeFormat("fr-FR", { dateStyle: "short", timeStyle: "short", timeZone: "Africa/Ouagadougou" });

export default async function DashboardPage() {
  const user = await requirePage("dashboard.view");
  const s = await getStats();
  const tiles = [
    { label: "Maquettes", value: s.total, hint: `${s.lastWeek} cette semaine` },
    ...STATUSES.map((st) => ({ label: MOCKUP_STATUS_LABELS[st], value: s.counts[st], hint: null as string | null })),
    { label: "Produits publiés", value: s.published, hint: `sur ${s.totalProducts}` },
  ];

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-extrabold text-brand">Bonjour {user.name.split(" ")[0]}</h1>
        <p className="text-sm text-muted-foreground">Vue d&apos;ensemble des maquettes créées par les clients.</p>
      </div>

      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-5">
        {tiles.map((t) => (
          <li key={t.label} className="rounded-xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">{t.label}</p>
            <p className="tabular mt-1 text-3xl font-extrabold">{t.value}</p>
            {t.hint ? <p className="tabular text-xs text-muted-foreground">{t.hint}</p> : null}
          </li>
        ))}
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Dernières maquettes</CardTitle>
            <CardDescription>Enregistrées ou modifiées récemment.</CardDescription>
          </CardHeader>
          <CardContent>
            {s.recent.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune maquette pour le moment.</p>
            ) : (
              <ul className="divide-y">
                {s.recent.map((m) => (
                  <li key={m.id}>
                    <Link href={`/admin/maquettes/${m.id}`} className="flex items-center justify-between gap-3 py-2 text-sm hover:text-brand">
                      <span className="min-w-0">
                        <span className="tabular block font-semibold">{m.reference}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {m.product.name} · {dateFmt.format(m.updatedAt)}
                        </span>
                      </span>
                      <Badge variant={STATUS_BADGE[m.status]}>{MOCKUP_STATUS_LABELS[m.status]}</Badge>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Produits populaires</CardTitle>
            <CardDescription>Par nombre de maquettes créées.</CardDescription>
          </CardHeader>
          <CardContent>
            {s.topProducts.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucune maquette pour le moment.</p>
            ) : (
              <ol className="space-y-2">
                {s.topProducts.map((p, i) => (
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
      </div>
    </div>
  );
}
