import type { Metadata, Viewport } from "next";
import { Montserrat } from "next/font/google";
import "./globals.css";

const montserrat = Montserrat({
  subsets: ["latin"],
  variable: "--font-montserrat",
  display: "swap",
  weight: ["400", "500", "600", "700", "800"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: "CHART Studio 3D — Maquettes 3D personnalisées", template: "%s · CHART Studio 3D" },
  description:
    "Personnalisez vos t-shirts, mugs, cartes de visite et supports imprimés en 3D, obtenez un prix indicatif et demandez votre devis à CHART, Ouagadougou.",
  applicationName: "CHART Studio 3D",
  openGraph: { type: "website", locale: "fr_BF", siteName: "CHART Studio 3D" },
};

export const viewport: Viewport = {
  themeColor: "#002B6A",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={montserrat.variable}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
