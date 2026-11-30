import NextAuth from "next-auth";
import { NextResponse } from "next/server";
import { authConfig } from "@/auth.config";
import { buildCsp, originOf } from "@/lib/csp";

const { auth } = NextAuth(authConfig);

const storageOrigins = [
  originOf(process.env.S3_PUBLIC_BASE_URL),
  originOf(process.env.S3_ENDPOINT),
  originOf(process.env.S3_PUBLIC_ENDPOINT),
];

/**
 * Proxy (ex-middleware) :
 * 1. pose une CSP avec nonce sur chaque page ;
 * 2. renvoie vers /connexion les visiteurs non connectés qui ouvrent /admin.
 *    (Ce n'est qu'un filtre rapide : chaque page et action admin revérifie
 *    l'utilisateur et ses droits en base.)
 */
export default auth((req) => {
  const { pathname, search } = req.nextUrl;

  if (pathname.startsWith("/admin") && !req.auth?.user) {
    const url = new URL("/connexion", req.nextUrl.origin);
    url.searchParams.set("callbackUrl", pathname + search);
    return NextResponse.redirect(url);
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp({ nonce, isDev: process.env.NODE_ENV !== "production", storageOrigins });

  const requestHeaders = new Headers(req.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const res = NextResponse.next({ request: { headers: requestHeaders } });
  res.headers.set("Content-Security-Policy", csp);
  return res;
});

export const config = {
  matcher: [
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icon|fonts|hdri|models|robots.txt|sitemap.xml).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
