import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <main className="grid min-h-[60dvh] place-items-center px-4">
      <div className="max-w-md space-y-4 text-center">
        <p className="text-sm font-bold tracking-wider text-chart-red uppercase">Accès refusé</p>
        <h1 className="text-2xl font-extrabold text-chart-blue">Cette section n&apos;est pas accessible avec votre rôle.</h1>
        <Button asChild>
          <Link href="/admin">Retour au tableau de bord</Link>
        </Button>
      </div>
    </main>
  );
}
