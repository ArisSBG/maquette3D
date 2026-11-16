import type { NextAuthConfig } from "next-auth";
import type { Role } from "@/lib/schemas/enums";

/**
 * Configuration Auth.js sans dépendance base de données : utilisée par le proxy
 * (vérification rapide du JWT) et étendue dans src/auth.ts avec le fournisseur Credentials.
 */
export const authConfig = {
  pages: { signIn: "/connexion" },
  session: { strategy: "jwt", maxAge: 60 * 60 * 12 },
  providers: [],
  callbacks: {
    jwt({ token, user }) {
      if (user) {
        token.id = user.id as string;
        token.role = user.role;
      }
      return token;
    },
    session({ session, token }) {
      if (token.id) session.user.id = token.id as string;
      if (token.role) session.user.role = token.role as Role;
      return session;
    },
  },
} satisfies NextAuthConfig;
