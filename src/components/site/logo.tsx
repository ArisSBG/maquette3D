import Link from "next/link";
import { cn } from "@/lib/utils";

/** Logotype texte CHART + « Studio 3D » (en attendant le fichier vectoriel officiel). */
export function Logo({ className, inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <Link href="/" className={cn("group inline-flex shrink-0 items-center gap-2", className)} aria-label="CHART Studio 3D — accueil">
      <span
        className={cn(
          "text-xl font-extrabold tracking-[0.18em]",
          inverted ? "text-white" : "text-chart-blue",
        )}
      >
        CHART
      </span>
      <span className="whitespace-nowrap rounded-sm bg-chart-yellow px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-chart-blue-900">
        Studio 3D
      </span>
    </Link>
  );
}
