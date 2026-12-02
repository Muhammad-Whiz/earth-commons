import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import { scryptSync, randomBytes, timingSafeEqual } from "node:crypto";
import { db } from "@/lib/db";

// Password hashing: scrypt with per-user random salt (no extra dependency).
// Format stored in User.passwordHash: "<salt-hex>:<hash-hex>"
export function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const hash = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${hash}`;
}

export function verifyPassword(password: string, stored: string | null): boolean {
  if (!stored || !stored.includes(":")) return false;
  const [salt, hash] = stored.split(":");
  const candidate = scryptSync(password, salt, 64);
  const expected = Buffer.from(hash, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

export const authOptions: NextAuthOptions = {
  // Credentials provider only in this environment; production adds Google/GitHub
  // OAuth + email magic links (Phase 12) without changing this session shape.
  providers: [
    CredentialsProvider({
      name: "EARTH COMMONS account",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email?.trim().toLowerCase();
        const password = credentials?.password;
        if (!email || !password) return null;
        const user = await db.user.findUnique({ where: { email } });
        if (!user || !user.passwordHash) return null;
        if (!verifyPassword(password, user.passwordHash)) return null;
        return {
          id: user.id,
          name: user.name,
          email: user.email,
          image: user.image,
        } as { id: string; name?: string | null; email?: string | null; image?: string | null };
      },
    }),
  ],
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },
  pages: { signIn: "/" },
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        token.uid = user.id;
        // Admin bootstrap: an email listed in ADMIN_EMAILS (comma-separated)
        // is promoted to role=admin the first time it signs in. This is the
        // documented unlock for the admin-only surfaces (Key Vault, manual
        // cron runs, team roles, push sends) on a fresh deployment.
        const adminEmails = (process.env.ADMIN_EMAILS ?? "")
          .split(",")
          .map((e) => e.trim().toLowerCase())
          .filter(Boolean);
        const email = typeof user.email === "string" ? user.email.toLowerCase() : null;
        if (email && adminEmails.includes(email)) {
          const current = await db.user.findUnique({ where: { id: user.id }, select: { role: true } });
          if (current && current.role !== "admin") {
            await db.user.update({ where: { id: user.id }, data: { role: "admin" } });
          }
        }
        const row = await db.user.findUnique({ where: { id: user.id }, select: { role: true, username: true, name: true } });
        token.role = row?.role ?? "student";
        token.username = row?.username ?? null;
        token.onboardingName = row?.name ?? null;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.id = (token.uid as string) ?? "";
        session.user.role = (token.role as string) ?? "student";
        session.user.username = (token.username as string | null) ?? null;
      }
      return session;
    },
  },
};
