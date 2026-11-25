import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { signOut } from "@/auth";
import { AdminNav, type AdminNavItem } from "@/components/admin/admin-nav";
import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";
import { FEATURES } from "@/lib/features";
import { can, type Action } from "@/lib/permissions";
import { ROLE_LABELS } from "@/lib/schemas/enums";
import { getStaffUser } from "@/server/auth-guard";

export const metadata: Metadata = { title: { default: "Back office", template: "%s · Back office" }, robots: { index: false } };

const NAV: (AdminNavItem & { action: Action })[] = [
  { key: "dashboard", href: "/admin", label: "Tableau de bord", action: "dashboard.view" },
  { key: "quotes", href: "/admin/devis", label: "Devis", action: "quote.view", soon: true },
  { key: "mockups", href: "/admin/maquettes", label: "Maquettes clients", action: "mockup.view" },
  { key: "products", href: "/admin/produits", label: "Produits 3D", action: "product.write" },
  { key: "categories", href: "/admin/categories", label: "Catégories", action: "category.write" },
  { key: "watermark", href: "/admin/filigrane", label: "Filigrane", action: "watermark.write", soon: true },
  { key: "settings", href: "/admin/reglages", label: "Réglages", action: "settings.write", soon: true },
  { key: "users", href: "/admin/utilisateurs", label: "Utilisateurs", action: "user.view", soon: true },
  { key: "audit", href: "/admin/journal", label: "Journal d'audit", action: "audit.view", soon: true },
];

async function logout() {
  "use server";
  await signOut({ redirectTo: "/connexion" });
}

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getStaffUser();
  if (!user) redirect("/connexion");

  // Les entrées sont filtrées selon le rôle ; chaque page revérifie quand même ses droits.
  const items: AdminNavItem[] = NAV.filter((n) => can(user, n.action) && (n.key !== "quotes" || FEATURES.quotes)).map(({ key, href, label, soon }) => ({ key, href, label, soon }));

  const userBlock = (
    <div className="flex items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="truncate text-sm font-bold text-white">{user.name}</p>
        <p className="text-xs text-sidebar-foreground/70">{ROLE_LABELS[user.role]}</p>
      </div>
      <form action={logout}>
        <Button
          type="submit"
          variant="ghost"
          size="icon"
          className="text-sidebar-foreground hover:bg-sidebar-accent hover:text-white"
          aria-label="Se déconnecter"
          title="Se déconnecter"
        >
          <LogOut aria-hidden />
        </Button>
      </form>
    </div>
  );

  return (
    <div className="min-h-dvh bg-muted/50 lg:grid lg:grid-cols-[256px_1fr]">
      <aside className="sticky top-0 hidden h-dvh flex-col gap-6 bg-sidebar p-4 lg:flex">
        <div className="px-2 pt-2">
          <Logo inverted />
        </div>
        <div className="flex-1 overflow-y-auto">
          <AdminNav items={items} orientation="vertical" />
        </div>
        <div className="border-t border-sidebar-border px-2 pt-4">{userBlock}</div>
      </aside>

      <header className="sticky top-0 z-30 space-y-3 bg-sidebar px-4 pt-3 pb-2 lg:hidden">
        <div className="flex items-center justify-between gap-3">
          <Logo inverted />
          <div className="max-w-[60%]">{userBlock}</div>
        </div>
        <AdminNav items={items} orientation="horizontal" />
      </header>

      <main className="min-w-0 px-4 py-6 sm:px-6 lg:px-10 lg:py-10">{children}</main>
    </div>
  );
}
