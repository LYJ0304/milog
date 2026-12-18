import { vi, it, expect } from "vitest"
import { GET } from "../app/api/export/route"
import { save } from "../app/actions"
vi.mock("@/lib/auth", () => ({ current: async () => null }))
it("blocks anonymous reads and writes", async () => {
  expect((await GET()).status).toBe(401)
  expect(await save({})).toContain("로그인")
})
