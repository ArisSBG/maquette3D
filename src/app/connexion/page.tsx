import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/site/logo";
import { getStaffUser } from "@/server/auth-guard";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Connexion équipe", robots: { index: false } };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ callbackUrl?: string }> }) {
  if (await getStaffUser()) redirect("/admin");
  const { callbackUrl } = await searchParams;

  return (
    <main className="grid min-h-dvh md:grid-cols-2">
      <section className="relative hidden overflow-hidden bg-chart-blue p-10 text-white md:flex md:flex-col md:justify-between">
        <div className="crop-marks pointer-events-none absolute inset-0" aria-hidden />
        <Logo inverted className="relative" />
        <div className="relative space-y-3">
          <p className="text-3xl leading-tight font-extrabold">Back office</p>
          <p className="max-w-sm text-white/75">Produits 3D, zones d&apos;impression, maquettes clients et suivi des devis.</p>
        </div>
      </section>
      <section className="flex items-center justify-center px-4 py-12">
        <div className="w-full max-w-sm space-y-8">
          <div className="space-y-2">
            <Logo className="md:hidden" />
            <h1 className="text-2xl font-extrabold text-chart-blue">Connexion équipe</h1>
            <p className="text-sm text-muted-foreground">Réservé à l&apos;équipe CHART.</p>
          </div>
          <LoginForm callbackUrl={callbackUrl} />
        </div>
      </section>
    </main>
  );
}
