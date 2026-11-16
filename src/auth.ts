import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { authConfig } from "@/auth.config";
import { loginSchema } from "@/lib/schemas/auth";
import { db } from "@/server/db";
import { checkRateLimit, consumeRateLimit, resetRateLimit } from "@/server/ratelimit";
import { writeAudit } from "@/server/audit";

class TooManyAttempts extends CredentialsSignin {
  override code = "too_many_attempts";
}

/** Hash factice : on compare quand même pour ne pas révéler par le temps de réponse qu'un email n'existe pas. */
const DUMMY_HASH = "$2b$12$PRCQ9/5Hxcvi0J2P97iwbO3.JrMfykz6uov5IX0sja8BJh3UQPKYW";

export const { handlers, auth, signIn, signOut } = NextAuth({
  ...authConfig,
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;
        const { email, password } = parsed.data;

        // Seuls les échecs comptent : 8 erreurs en 15 min bloquent l'email.
        if (!(await checkRateLimit("login", email)).ok) throw new TooManyAttempts();

        const user = await db.user.findUnique({ where: { email } });
        // Laravel produit des hashes « $2y$ » : identiques à « $2b$ » pour bcrypt.
        const hash = (user?.passwordHash ?? DUMMY_HASH).replace(/^\$2y\$/, "$2b$");
        const valid = await bcrypt.compare(password, hash);
        if (!user || !user.active || !valid) {
          await consumeRateLimit("login", email);
          return null;
        }

        await resetRateLimit("login", email);
        await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
        await writeAudit({ userId: user.id, action: "auth.login", entity: "User", entityId: user.id });
        return { id: user.id, email: user.email, name: user.name, role: user.role };
      },
    }),
  ],
});
