import Link from "next/link";
import { Logo } from "@/components/site/logo";
import { Button } from "@/components/ui/button";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
        <Logo />
        <nav className="flex items-center gap-1 sm:gap-2" aria-label="Navigation principale">
          <Link href="/#catalogue" className="hidden rounded-md px-3 py-2 text-sm font-semibold text-foreground/80 hover:text-chart-blue sm:block">
            Catalogue
          </Link>
          <Link href="/#comment-ca-marche" className="hidden rounded-md px-3 py-2 text-sm font-semibold text-foreground/80 hover:text-chart-blue md:block">
            Comment ça marche
          </Link>
          <Button asChild variant="cta" size="sm" className="h-9 px-4">
            <Link href="/#catalogue">Créer ma maquette</Link>
          </Button>
        </nav>
      </div>
    </header>
  );
}
