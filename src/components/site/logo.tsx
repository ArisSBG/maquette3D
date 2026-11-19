import Link from "next/link";
import { BRAND } from "@/lib/brand";
import { cn } from "@/lib/utils";

/** Logotype : cube isométrique + nom de l'application. */
export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <Link href="/" className={cn("group inline-flex shrink-0 items-center gap-2", className)} aria-label={`${BRAND.name} — accueil`}>
      <svg viewBox="0 0 32 32" className="size-7" aria-hidden>
        <path d="M16 3 28 9.5v13L16 29 4 22.5v-13Z" fill={inverted ? "#ffffff" : "var(--brand)"} />
        <path d="M16 3 28 9.5 16 16 4 9.5Z" fill={inverted ? "rgba(108,71,255,.35)" : "rgba(255,255,255,.35)"} />
        <path d="M16 16v13L4 22.5v-13Z" fill={inverted ? "rgba(29,26,57,.12)" : "rgba(29,26,57,.18)"} />
      </svg>
      <span className={cn("text-xl font-semibold tracking-tight", inverted ? "text-white" : "text-brand-900")}>{BRAND.name.toLowerCase()}</span>
    </Link>
  );
}
