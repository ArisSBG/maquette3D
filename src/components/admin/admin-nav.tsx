"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Box,
  ClipboardList,
  FolderTree,
  Gauge,
  Images,
  ScrollText,
  Settings,
  Stamp,
  Users,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";

export type AdminNavKey =
  | "dashboard"
  | "quotes"
  | "mockups"
  | "products"
  | "categories"
  | "watermark"
  | "settings"
  | "users"
  | "audit";

export interface AdminNavItem {
  key: AdminNavKey;
  href: string;
  label: string;
  /** Section prévue dans une étape ultérieure : affichée mais désactivée. */
  soon?: boolean;
}

const ICONS: Record<AdminNavKey, LucideIcon> = {
  dashboard: Gauge,
  quotes: ClipboardList,
  mockups: Images,
  products: Box,
  categories: FolderTree,
  watermark: Stamp,
  settings: Settings,
  users: Users,
  audit: ScrollText,
};

export function AdminNav({ items, orientation }: { items: AdminNavItem[]; orientation: "vertical" | "horizontal" }) {
  const pathname = usePathname();
  const isActive = (href: string) => (href === "/admin" ? pathname === "/admin" : pathname.startsWith(href));

  return (
    <nav aria-label="Back office" className={cn(orientation === "vertical" ? "space-y-1" : "flex gap-1 overflow-x-auto pb-1")}>
      {items.map((item) => {
        const Icon = ICONS[item.key];
        const active = isActive(item.href);
        const base = cn(
          "flex shrink-0 items-center gap-3 rounded-md px-3 py-2 text-sm font-semibold transition-colors",
          orientation === "horizontal" && "gap-2 px-3 py-1.5 text-xs",
        );
        if (item.soon) {
          return (
            <span
              key={item.key}
              className={cn(base, "cursor-not-allowed text-sidebar-foreground/40")}
              title="Disponible dans une prochaine étape"
            >
              <Icon className="size-4" aria-hidden />
              {item.label}
            </span>
          );
        }
        return (
          <Link
            key={item.key}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              base,
              active
                ? "bg-sidebar-primary text-sidebar-primary-foreground"
                : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
