import { Logo } from "@/components/site/logo";

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-chart-blue-900 text-white/80">
      <div className="mx-auto grid max-w-6xl gap-8 px-4 py-10 sm:grid-cols-3">
        <div className="space-y-3">
          <Logo inverted />
          <p className="text-sm">Design graphique et impression à Ouagadougou, Burkina Faso.</p>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-bold text-white">Besoin d&apos;aide ?</p>
          <p>Écrivez-nous sur WhatsApp depuis votre maquette : votre référence MQ- est jointe automatiquement.</p>
        </div>
        <div className="space-y-2 text-sm">
          <p className="font-bold text-white">Prix indicatifs</p>
          <p>Les prix affichés sont indicatifs. Le devis final est confirmé par l&apos;équipe CHART.</p>
        </div>
      </div>
      <div className="border-t border-white/10 py-4 text-center text-xs text-white/50">© {new Date().getFullYear()} CHART</div>
    </footer>
  );
}
