import { vi, it, expect } from "vitest"
import { GET } from "@/app/api/export/route"
import { save } from "@/app/actions"
vi.mock("@/lib/auth", () => ({ current: async () => null }))
it("blocks anonymous reads and writes", async () => {
  expect((await GET()).status).toBe(401)
  expect((await save({})).error).toContain("로그인")
})

it("blocks signup from other origins and non-JSON forms", async () => {
  const { POST } = await import("@/app/api/signup/route")
  const url = new URL("/api/signup", process.env.NEXTAUTH_URL || "http://localhost:3000")
  const request = (origin: string) => new Request(url, { method: "POST", headers: { origin } })
  expect((await POST(request("https://other.example"))).status).toBe(403)
  expect((await POST(request(url.origin))).status).toBe(415)
})
