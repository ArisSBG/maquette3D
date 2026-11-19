import type { Metadata, Viewport } from "next";
import { Poppins } from "next/font/google";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const poppins = Poppins({
  subsets: ["latin"],
  variable: "--font-poppins",
  display: "swap",
  weight: ["400", "500", "600", "700"],
});

const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: { default: `${BRAND.name} — ${BRAND.tagline}`, template: `%s · ${BRAND.name}` },
  description:
    "Personnalisez vos t-shirts, mugs, cartes de visite et supports imprimés en 3D, obtenez un prix indicatif et partagez votre maquette.",
  applicationName: BRAND.name,
  openGraph: { type: "website", locale: BRAND.locale, siteName: BRAND.name },
};

export const viewport: Viewport = {
  themeColor: "#6C47FF",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={poppins.variable}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
