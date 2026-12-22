import "dotenv/config"
import { randomUUID } from "node:crypto"
import { afterAll, beforeEach, expect, it } from "vitest"
import { eq } from "drizzle-orm"
import { read, write } from "@/lib/ledger"
import { client, db } from "@/lib/db"
import { users, settings } from "@/lib/schema"
import { totals, slots, changes, rewardStatus } from "@/lib/model"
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
const add = (type: string, amount = 1, id: string = randomUUID(), edit = false) =>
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
it("converts two days in one entry and validates increases at the original rate", async () => {
  await add("earn", 32)
  const id = randomUUID()
  await add("convert", 2, id)
  expect((await read(uid)).entries.filter((entry) => entry.type === "convert")).toMatchObject([
    { id, points: -20, reward: 2, rate: 10 },
  ])
  expect(await balance()).toMatchObject({ points: 12, reward: 2 })
  await write(uid, { op: "settings", rate: 20 })
  await expect(add("convert", 4, id, true)).rejects.toThrow("부족")
  await add("convert", 3, id, true)
  expect(await balance()).toMatchObject({ points: 2, reward: 3 })
})

it("rejects a multi-day conversion that exceeds the Army cap without spending points", async () => {
  await write(uid, { op: "serviceProfile", branch: "육군", enlistmentDate: "2026-04-06" })
  await add("reward", 15)
  await add("earn", 20)
  await expect(add("convert", 2)).rejects.toThrow("16일")
  await expect(add("convert", 0)).rejects.toThrow("일수")
  expect(await balance()).toMatchObject({ points: 20, reward: 15 })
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
it("saves several entries in order and rolls back a batch if a later conversion fails", async () => {
  const batch = {
    op: "entryBatch",
    reviewId: null,
    newReview: { year: 2026, month: 5, round: 1, reviewDate: null },
    occurredAt: "2026-05-10",
    included: false,
    expectedRate: 10,
    items: [
      { id: randomUUID(), type: "earn", amount: 10, title: "상점" },
      { id: randomUUID(), type: "convert", amount: 1, title: "" },
      { id: randomUUID(), type: "convert", amount: 1, title: "" },
    ],
  }
  await expect(write(uid, batch)).rejects.toThrow("부족")
  expect(await read(uid)).toMatchObject({ rounds: [], entries: [] })

  await write(uid, { ...batch, items: batch.items.slice(0, 2) })
  const { rounds, entries } = await read(uid)
  expect(rounds).toHaveLength(1)
  expect(entries.map((entry) => entry.reviewId)).toEqual([rounds[0].id, rounds[0].id])
  expect(await balance()).toMatchObject({ points: 0, reward: 1 })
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

const opening = {
  op: "opening",
  id: null,
  branch: "육군",
  points: 15,
  reward: 4,
  used: 3,
  occurredAt: "2025-06-01",
}
it("can defer onboarding, save zeroes and correct a single opening", async () => {
  await write(uid, { op: "skip" })
  expect((await read(uid)).prefs.onboardingSkippedAt).toBeInstanceOf(Date)
  const zero = { ...opening, points: 0, reward: 0, used: 0, annual: 7 }
  const results = await Promise.allSettled([write(uid, zero), write(uid, zero)])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  const { prefs, entries } = await read(uid)
  expect(prefs.onboardingCompletedAt).toBeInstanceOf(Date)
  expect(prefs.onboardingSkippedAt).toBeNull()
  expect(entries).toHaveLength(1)
  const id = entries[0].id
  await add("earn", 1)
  await write(uid, { ...opening, id })
  expect(await balance()).toMatchObject({
    points: 16,
    annual: 7,
    reward: 4,
    rewardAcquired: 7,
    used: 3,
  })
  await expect(add("reward", 1, id, true)).rejects.toThrow()
  await expect(write(uid, { op: "delete", target: "entry", id })).rejects.toThrow()
})
it("validates initial quantities, dates and the existing branch on the server", async () => {
  await db.update(settings).set({ branch: "육군" }).where(eq(settings.userId, uid))
  for (const invalid of [
    { points: -1 },
    { annual: -1 },
    { annual: 1.5 },
    { annual: "" },
    { annual: 25, branch: "해군" },
    { reward: 0.5 },
    { used: "" },
    { occurredAt: "9999-12-30" },
    { reward: 14, branch: "공군" },
  ]) {
    await expect(write(uid, { ...opening, ...invalid })).rejects.toThrow()
  }
  expect((await read(uid)).entries).toHaveLength(0)
})
it("excludes restored reviews, conversions and past leave from balances and progress", async () => {
  const past = {
    op: "entry",
    type: "earn",
    amount: 5,
    id: randomUUID(),
    included: true,
    occurredAt: "2025-04-03",
    newReview: { year: 2025, month: 4, round: 1, reviewDate: null },
  }
  await expect(write(uid, past)).rejects.toThrow("초기 기록")
  await write(uid, opening)
  await write(uid, past)
  const reviewId = (await read(uid)).rounds[0].id
  await write(uid, {
    ...past,
    newReview: undefined,
    reviewId,
    id: randomUUID(),
    type: "convert",
    expectedRate: 10,
  })
  await write(uid, {
    op: "leave",
    type: "reward",
    status: "used",
    id: randomUUID(),
    included: true,
    startDate: "2025-05-01",
    endDate: "2025-05-03",
    days: 3,
  })
  const b = await balance()
  expect(b).toMatchObject({
    points: 15,
    earned: 0,
    reward: 4,
    used: 3,
    rewardAcquired: 7,
    rewardUsed: 3,
  })
  expect(rewardStatus("육군", 10, b)).toMatchObject({
    missing: 9,
    equivalent: 85,
    target: 160,
    needed: 75,
    convertible: 1,
  })
  expect(rewardStatus("육군", null, b)).toMatchObject({ target: null, convertible: 0 })
  await write(uid, { ...past, newReview: undefined, reviewId, edit: true, included: false })
  expect((await balance()).points).toBe(20)
})
it.each([
  [14, 2, 2],
  [15, 2, 1],
  [15, 3, 1],
  [16, 2, 0],
])("clips %i + %i to credit %i days", async (acquired, requested, actual) => {
  await write(uid, { ...opening, reward: acquired - opening.used })
  await leave("reward", "planned")
  await leave("reward")
  const warning = await add("reward", requested)
  if (actual < requested) expect(warning).toContain("16일")
  else expect(warning).toBeUndefined()
  expect((await read(uid)).entries.find((t) => t.type === "reward")).toMatchObject({
    reward: actual,
    requestedReward: requested,
  })
  await add("earn", 100)
  await expect(add("convert")).rejects.toThrow("16일")
  const b = await balance()
  expect(b).toMatchObject({
    points: 115,
    rewardAcquired: 16,
    rewardUsed: 5,
    reward: 11,
    planned: 2,
  })
  expect(rewardStatus("육군", 10, b)).toMatchObject({
    equivalent: 160,
    missing: 0,
    convertible: 0,
    needed: 0,
  })
})
it("serializes grants and conversions for the last available day", async () => {
  await write(uid, { ...opening, points: 30, reward: 12 })
  await Promise.allSettled([add("convert"), add("convert"), add("reward", 2)])
  const { entries } = await read(uid)
  expect(entries.filter((t) => t.type === "convert").length).toBeLessThanOrEqual(1)
  const grant = entries.find((t) => t.type === "reward")!
  expect(grant.requestedReward).toBe(2)
  expect(await balance()).toMatchObject({
    points: grant.reward === 1 ? 30 : 20,
    rewardAcquired: 16,
  })
})
it("never re-credits overflow after deleting another grant or editing a memo", async () => {
  await write(uid, opening)
  const prior = randomUUID(),
    partial = randomUUID()
  await add("reward", 8, prior)
  await add("reward", 3, partial)
  await write(uid, { op: "delete", target: "entry", id: prior })
  await write(uid, {
    op: "entry",
    type: "reward",
    id: partial,
    edit: true,
    amount: 3,
    memo: "updated",
    occurredAt: "2025-07-01",
  })
  expect((await balance()).rewardAcquired).toBe(8)
})
it.each(["해군", "공군"])("does not apply the Army limit to %s", async (branch) => {
  await write(uid, { ...opening, branch, reward: 14 })
  await add("reward", 3)
  await add("convert")
  expect((await balance()).rewardAcquired).toBe(21)
  expect(rewardStatus(branch, 10, await balance()).limit).toBeNull()
})

it("limits Army annual grants across initial edits, leave usage and concurrent awards", async () => {
  await write(uid, { ...opening, annual: 23 })
  await leave("annual")
  const results = await Promise.allSettled([add("annual"), add("annual")])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect((await balance()).annual).toBe(22)
  const { entries } = await read(uid)
  const id = entries.find((t) => t.type === "initial")!.id
  await expect(write(uid, { ...opening, id, annual: 24 })).rejects.toThrow("24일")
  await write(uid, { ...opening, id, annual: 0 })
  expect((await read(uid)).entries.find((t) => t.id === id)?.annual).toBe(0)
})
it("excludes restored annual grants and checks them again if counted", async () => {
  await write(uid, { ...opening, annual: 24 })
  const restored = {
    op: "entry",
    id: randomUUID(),
    type: "annual",
    amount: 5,
    included: true,
    occurredAt: "2025-05-01",
  }
  await write(uid, restored)
  expect((await balance()).annual).toBe(24)
  await expect(write(uid, { ...restored, edit: true, included: false })).rejects.toThrow("24일")
})
it.each(["해군", "공군"])("keeps the Army annual limit separate from %s", async (branch) => {
  await write(uid, { ...opening, branch, annual: 25 })
  await add("annual", 2)
  expect((await balance()).annual).toBe(27)
})

it("edits, removes and adds entries in one round without changing other rounds", async () => {
  const base = {
    op: "entryBatch",
    reviewId: null,
    occurredAt: "2026-05-10",
    included: false,
    memo: "원래 메모",
    expectedRate: 10,
  }
  const makeItem = (title: string, amount: number) => ({
    id: randomUUID(),
    title,
    amount,
    type: "earn",
  })
  const first = makeItem("수정 전", 8)
  const second = makeItem("삭제 예정", 2)
  const other = makeItem("다른 회차", 3)
  const slot = { year: 2026, month: 5, reviewDate: null }
  await write(uid, { ...base, items: [first, second], newReview: { ...slot, round: 1 } })
  await write(uid, { ...base, items: [other], newReview: { ...slot, round: 2 } })

  const { rounds, entries } = await read(uid)
  const version = (id: string) => entries.find((entry) => entry.id === id)!.updatedAt.toISOString()
  const reviewId = rounds.find((round) => round.round === 1)!.id
  const updated = { ...first, title: "수정 후", amount: 10, version: version(first.id) }
  const converted = { ...makeItem("전환", 1), type: "convert" }
  const edit = {
    ...base,
    op: "reviewEntries",
    reviewId,
    occurredAt: "2026-05-11",
    memo: "",
    removed: [{ id: second.id, version: version(second.id) }],
    items: [updated, converted],
  }
  await expect(
    write(uid, { ...edit, removed: [{ id: other.id, version: version(other.id) }] }),
  ).rejects.toThrow("심의 내역이 변경")
  await expect(
    write(uid, { ...edit, items: [...edit.items, { ...converted, id: randomUUID() }] }),
  ).rejects.toThrow("부족")
  expect((await read(uid)).entries).toEqual(entries)

  await write(uid, edit)
  const result = (await read(uid)).entries
  expect(result.find((entry) => entry.id === first.id)).toMatchObject({
    title: "수정 후",
    points: 10,
    occurredAt: base.occurredAt,
    memo: base.memo,
    reviewId,
  })
  expect(result.some((entry) => entry.id === second.id)).toBe(false)
  expect(result.find((entry) => entry.id === other.id)?.points).toBe(3)
  expect(result.find((entry) => entry.id === converted.id)).toMatchObject({ reviewId, reward: 1 })
  await expect(write(uid, edit)).rejects.toThrow("심의 내역이 변경")
})

it("updates service details without changing saved settings or ledger entries", async () => {
  await add("earn", 5)
  const before = await read(uid)
  const profile = { op: "serviceProfile", branch: "해군", enlistmentDate: "2026-04-06" }
  await write(uid, profile)
  await expect(write(uid, { ...profile, branch: "미분류" })).rejects.toThrow()
  await expect(write(uid, { ...profile, enlistmentDate: "2026-02-30" })).rejects.toThrow()

  const after = await read(uid)
  expect(after.prefs).toMatchObject({
    branch: "해군",
    enlistmentDate: "2026-04-06",
    rate: before.prefs.rate,
    theme: before.prefs.theme,
  })
  expect(after.entries).toEqual(before.entries)
})

it("tracks comfort leave independently of the Army annual and reward caps", async () => {
  await write(uid, { ...opening, annual: 24, reward: 13, used: 3, comfort: 2 })
  const grant = randomUUID()
  await add("comfort", 3, grant)
  const id = randomUUID()
  await leave("comfort", "planned", id)
  expect(await balance()).toMatchObject({
    annual: 24,
    reward: 13,
    rewardAcquired: 16,
    comfort: 5,
    remaining: 42,
    planned: 2,
    available: 40,
  })

  await Promise.all([leave("comfort", "used", id, true), leave("comfort", "used", id, true)])
  expect(await balance()).toMatchObject({ annual: 24, reward: 13, comfort: 3, used: 5, planned: 0 })
  const usedEntry = (await read(uid)).entries.find((entry) => entry.leaveId === id)
  expect(usedEntry).toMatchObject({ type: "comfortUsed", comfort: -2, annual: 0, reward: 0 })

  await leave("comfort", "cancelled", id, true)
  expect((await balance()).comfort).toBe(5)
  await add("comfort", 1, grant, true)
  expect((await balance()).comfort).toBe(3)
  await write(uid, { op: "delete", target: "entry", id: grant })
  expect((await balance()).comfort).toBe(2)
})
