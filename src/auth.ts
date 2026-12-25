import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import { z } from "zod";
import { db } from "@/lib/db";
import { DEMO_EMAIL, demoEnabled } from "@/lib/demo";
import { hashPassword, verifyPassword } from "@/lib/password";
import { MINUTE, reserve } from "@/lib/rate-window";

declare module "next-auth" {
  interface Session {
    user: { id: string; name: string; email: string };
  }
}

class TooManyAttempts extends CredentialsSignin {
  code = "throttled";
}

const Input = z.object({ email: z.email().max(200), password: z.string().min(1).max(200) });

// Compared against when the email is unknown, so both paths take the same time.
let decoy: Promise<string> | undefined;

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/signin" },
  // A wrong password is an everyday event, not something to fill the log with.
  logger: { error: (e) => void (e instanceof CredentialsSignin || console.error(e)) },
  providers: [
    Credentials({
      id: "password",
      credentials: { email: {}, password: {} },
      async authorize(raw) {
        const input = Input.safeParse(raw);
        if (!input.success) return null;
        const email = input.data.email.toLowerCase();
        if (!(await reserve(`signin:${email}`, 15 * MINUTE, 10))) throw new TooManyAttempts();
        const user = await db.user.findUnique({ where: { email } });
        const hash = user?.passwordHash ?? (await (decoy ??= hashPassword("decoy")));
        const ok = await verifyPassword(input.data.password, hash);
        // The demo account signs in through its own button, never with a password.
        if (!user || !ok || user.email === DEMO_EMAIL) return null;
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    Credentials({
      id: "demo",
      credentials: {},
      async authorize() {
        if (!demoEnabled()) return null;
        const user = await db.user.findUnique({ where: { email: DEMO_EMAIL } });
        return user && { id: user.id, name: user.name, email: user.email };
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },
    session({ session, token }) {
      session.user.id = token.sub ?? "";
      return session;
    },
  },
});
