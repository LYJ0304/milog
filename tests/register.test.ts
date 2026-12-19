import "dotenv/config"
import { randomUUID } from "node:crypto"
import { compare } from "bcryptjs"
import { eq } from "drizzle-orm"
import { afterAll, expect, it } from "vitest"
import { client, db } from "@/lib/db"
import { read } from "@/lib/ledger"
import { register } from "@/lib/register"
import { users } from "@/lib/schema"

const input = {
  name: " 홍길동 ",
  username: randomUUID(),
  password: randomUUID().slice(0, 8),
  branch: "공군",
  enlistmentDate: "2024-02-29",
}

afterAll(async () => {
  await db.delete(users).where(eq(users.username, input.username))
  await client.end()
})

it.each([
  { name: undefined },
  { name: "  " },
  { name: "가".repeat(51) },
  { username: "a b" },
  { password: "1234567" },
  { password: "가".repeat(25) },
  { branch: "기타" },
  { branch: undefined },
  { enlistmentDate: "2025-02-29" },
  { enlistmentDate: "" },
])("rejects invalid signup fields %o", async (change) => {
  expect(await register({ ...input, ...change })).not.toBe("")
})

it("creates one account with service details even on concurrent signup", async () => {
  const results = await Promise.all([register(input), register(input)])
  expect(results.sort()).toEqual(["", "이미 사용 중인 아이디예요."])
  const [user] = await db.select().from(users).where(eq(users.username, input.username))
  expect(user.name).toBe("홍길동")
  expect(await compare(input.password, user.passwordHash)).toBe(true)
  const data = await read(user.id)
  expect(data.prefs).toMatchObject({
    rate: 10,
    branch: input.branch,
    enlistmentDate: input.enlistmentDate,
  })
  expect(data.entries).toEqual([])
})
