import "dotenv/config"
import { randomUUID } from "node:crypto"
import { afterAll, beforeEach, expect, it } from "vitest"
import { eq } from "drizzle-orm"
import { read, write } from "@/lib/ledger"
import { client, db } from "@/lib/db"
import { users, settings } from "@/lib/schema"
import { totals, slots, changes } from "@/lib/model"
let uid: string
const ids: string[] = []
beforeEach(async () => {
  uid = randomUUID()
  ids.push(uid)
  await db.insert(users).values({ id: uid, username: uid, passwordHash: "disabled" })
  await db.insert(settings).values({ userId: uid })
})
afterAll(async () => {
  for (const id of ids) await db.delete(users).where(eq(users.id, id))
  await client.end()
})
const add = (type: string, amount = 1, id = randomUUID(), edit = false) =>
  write(uid, { op: "entry", id, type, amount, occurredAt: "2026-07-01", expectedRate: 10, edit })
const balance = async () => {
  const d = await read(uid)
  return totals(d.entries, d.list)
}
const leave = (type = "annual", status = "used", id = randomUUID(), edit = false) =>
  write(uid, {
    op: "leave",
    type,
    status,
    id,
    edit,
    startDate: "2026-07-01",
    endDate: "2026-07-02",
    days: 2,
  })
it("credits points", async () => {
  await add("earn", 12)
  expect(await balance()).toMatchObject({ points: 12, earned: 12 })
})
it("deducts penalties", async () => {
  await add("earn", 5)
  await add("deduct", 2)
  expect((await balance()).points).toBe(3)
})
it("converts atomically", async () => {
  await add("earn", 12)
  await add("convert")
  expect(await balance()).toMatchObject({ points: 2, reward: 1 })
})
it("rejects insufficient points", async () => {
  await expect(add("convert")).rejects.toThrow("부족")
  expect((await balance()).reward).toBe(0)
})
it.each([true, false])("serializes concurrent conversions, replay=%s", async (replay) => {
  await add("earn", replay ? 20 : 10)
  const id = randomUUID()
  const results = await Promise.allSettled([
    add("convert", 1, id),
    add("convert", 1, replay ? id : randomUUID()),
  ])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect(await balance()).toMatchObject({ points: replay ? 10 : 0, reward: 1 })
})
it("credits a direct commendation", async () => {
  await add("reward", 2)
  expect((await balance()).reward).toBe(2)
})
it.each(["annual", "reward"])("spends only %s", async (type) => {
  await add("annual", 5)
  await add("reward", 5)
  await leave(type)
  expect(await balance()).toMatchObject({ annual: 5, reward: 5, [type]: 3 })
})
it("recomputes after edits and deletes", async () => {
  const id = randomUUID()
  await add("earn", 4, id)
  await add("earn", 2, id, true)
  expect((await balance()).points).toBe(2)
  await write(uid, { op: "delete", target: "entry", id })
  expect((await balance()).points).toBe(0)
})
it("reserves without spending", async () => {
  await leave("annual", "planned")
  expect(await balance()).toMatchObject({ remaining: 0, available: -2, planned: 2 })
})
it("posts completion once even on repeated edits", async () => {
  const id = randomUUID()
  await leave("annual", "planned", id)
  await add("annual", 6)
  await Promise.all([leave("annual", "used", id, true), leave("annual", "used", id, true)])
  expect(await balance()).toMatchObject({ annual: 4, used: 2, planned: 0 })
})
it("excludes cancellations", async () => {
  const id = randomUUID()
  await leave("annual", "used", id)
  await leave("annual", "cancelled", id, true)
  expect((await balance()).remaining).toBe(0)
})
it("distinguishes missing and empty rounds and enforces uniqueness", async () => {
  const r = { op: "review", year: 2026, month: 12, round: 2, status: "none", reviewDate: null }
  await write(uid, { ...r, id: randomUUID() })
  await expect(write(uid, { ...r, id: randomUUID() })).rejects.toThrow()
  const rows = slots(2026, (await read(uid)).rounds)
  expect(rows).toHaveLength(24)
  expect(rows[0].review?.status).toBe("none")
  expect(rows[1].review).toBeUndefined()
})
it("retains historical rates", async () => {
  await add("earn", 10)
  await add("convert")
  await write(uid, { op: "settings", theme: "dark", rate: 20 })
  expect((await read(uid)).entries.find((t) => t.type === "convert")?.rate).toBe(10)
  expect((await balance()).points).toBe(0)
})
it("isolates users", async () => {
  const id = randomUUID()
  await add("earn", 5, id)
  await expect(write(ids[0], { op: "delete", target: "entry", id })).rejects.toThrow()
  expect((await balance()).points).toBe(5)
})

it("saves a round and its first entry together and rolls back a failed conversion", async () => {
  const newReview = { year: 2026, month: 5, round: 1, reviewDate: null }
  const entry = {
    op: "entry",
    id: randomUUID(),
    newReview,
    occurredAt: "2026-05-10",
    type: "convert",
    expectedRate: 10,
  }
  await expect(write(uid, entry)).rejects.toThrow("부족")
  expect((await read(uid)).rounds).toHaveLength(0)
  await write(uid, { ...entry, type: "earn", amount: 2 })
  await expect(write(uid, { ...entry, id: randomUUID(), type: "earn" })).rejects.toThrow(
    "이미 등록",
  )
  const { rounds, entries } = await read(uid)
  expect(rounds).toHaveLength(1)
  expect(entries).toHaveLength(1)
  expect(entries[0].reviewId).toEqual(rounds[0].id)
})
it("distinguishes offsetting points from a round without entries", async () => {
  await add("earn", 1)
  await add("deduct", 1)
  expect(changes((await read(uid)).entries)).toBe("0점")
  expect(changes([])).toBe("")
})
it("changes theme and rate independently", async () => {
  await write(uid, { op: "settings", theme: "dark" })
  expect((await read(uid)).prefs.rate).toBe(10)
  await write(uid, { op: "settings", rate: null })
  expect((await read(uid)).prefs).toMatchObject({ rate: null, theme: "dark" })
})

it("defaults to 10 points per day and only converts on request", async () => {
  expect((await read(uid)).prefs.rate).toBe(10)
  await add("earn", 9)
  await expect(add("convert")).rejects.toThrow("부족")
  await add("earn", 1)
  expect(await balance()).toMatchObject({ points: 10, reward: 0 })
  await add("convert")
  expect(await balance()).toMatchObject({ points: 0, reward: 1 })
  await expect(add("convert")).rejects.toThrow("부족")
})
