import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function NotFound() {
  return (
    <main className="grid min-h-dvh place-items-center px-4">
      <div className="max-w-md space-y-4 text-center">
        <p className="tabular text-6xl font-extrabold text-chart-yellow">404</p>
        <h1 className="text-2xl font-extrabold text-chart-blue">Page introuvable</h1>
        <p className="text-muted-foreground">Le lien est peut-être incomplet ou la maquette a été supprimée.</p>
        <Button asChild variant="cta">
          <Link href="/">Retour au catalogue</Link>
        </Button>
      </div>
    </main>
  );
}
