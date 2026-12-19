import { getServerSession, type NextAuthOptions } from "next-auth"
import Credentials from "next-auth/providers/credentials"
import { compare } from "bcryptjs"
import { eq } from "drizzle-orm"
import { db } from "./db"
import { users } from "./schema"
import { z } from "zod"
const attempts = new Map<string, number[]>()
export const auth: NextAuthOptions = {
  session: { strategy: "jwt", maxAge: 86400 * 7 },
  useSecureCookies:
    process.env.NODE_ENV === "production" || process.env.NEXTAUTH_URL?.startsWith("https://"),
  providers: [
    Credentials({
      credentials: { username: {}, password: { type: "password" } },
      async authorize(input) {
        const parsed = z
          .object({
            username: z.string().regex(/^[\w.-]{3,40}$/),
            password: z
              .string()
              .max(72)
              .refine((v) => Buffer.byteLength(v) <= 72),
          })
          .safeParse(input)
        if (!parsed.success) return null
        const { username, password } = parsed.data
        const now = Date.now()
        for (const key of ["*", username]) {
          const recent = (attempts.get(key) ?? []).filter((t) => now - t < 60_000)
          if (recent.length >= (key === "*" ? 40 : 6)) return null
          attempts.set(key, [...recent, now])
        }
        if (attempts.size > 500)
          for (const [k, v] of attempts) if (now - v.at(-1)! > 60000) attempts.delete(k)
        const [u] = await db.select().from(users).where(eq(users.username, username))
        if (
          !(await compare(
            password,
            u?.passwordHash ?? "$2b$12$012345678901234567890u0123456789012345678901234567890",
          )) ||
          !u
        )
          return null
        return { id: u.id, name: u.username }
      },
    }),
  ],
  callbacks: {
    session({ session, token }) {
      return { ...session, user: { name: token.sub } }
    },
  },
}
export async function current() {
  return (await getServerSession(auth))?.user?.name
}
