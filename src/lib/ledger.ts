import { z } from "zod"
import { and, eq, desc } from "drizzle-orm"
import { db } from "./db"
import { leaves, reviews, transactions, settings, users } from "./schema"
import {
  annualCapacity,
  armyAnnualLimit,
  totals,
  labels,
  leaveLabels,
  branches,
  openingOf,
  armyLimit,
  today,
  rewardStatus,
} from "./model"
const number = z.coerce.number().int().min(-1000000).max(1000000)
const memo = z.string().trim().max(500).default("")
const id = z.uuid()
const record = { id, edit: z.boolean().default(false), memo }
const slot = {
  year: number.min(1900).max(9999),
  month: number.min(1).max(12),
  round: number.min(1).max(2),
  reviewDate: z.iso.date().nullable(),
}
const count = z
  .union([z.number(), z.string().regex(/^\d+$/)])
  .transform(Number)
  .pipe(z.int().min(0).max(1000000))
const command = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("serviceProfile"),
    branch: z.enum(branches),
    enlistmentDate: z.iso.date().refine((date) => !date.startsWith("0000")),
  }),
  z.object({ op: z.literal("skip") }),
  z.object({
    op: z.literal("opening"),
    id: id.nullable(),
    points: count,
    reward: count,
    used: count,
    annual: count.optional(),
    comfort: count.optional(),
    occurredAt: z.iso.date(),
    branch: z.enum(branches).optional(),
  }),
  z.object({
    op: z.literal("settings"),
    theme: z.enum(["light", "dark"]).optional(),
    rate: number.min(1).nullable().optional(),
  }),
  z.object({
    op: z.literal("review"),
    ...record,
    ...slot,
    status: z.enum(["none", "done"]),
  }),
  z.object({
    op: z.literal("leave"),
    ...record,
    included: z.boolean().default(false),
    type: z.enum(["annual", "reward", "comfort"]),
    status: z.enum(["planned", "used", "cancelled"]),
    days: number.min(1),
    startDate: z.iso.date(),
    endDate: z.iso.date(),
  }),
  z.object({ op: z.literal("delete"), target: z.enum(["entry", "leave", "review"]), id }),
  z.object({
    op: z.literal("entry"),
    ...record,
    newReview: z.object(slot).optional(),
    included: z.boolean().default(false),
    reviewId: id.nullable().default(null),
    title: z.string().trim().max(100).default(""),
    type: z.enum(["initial", "earn", "deduct", "adjust", "convert", "annual", "reward", "comfort"]),
    amount: number.default(1),
    points: number.min(0).default(0),
    annual: number.min(0).default(0),
    comfort: number.min(0).optional(),
    reward: number.min(0).default(0),
    occurredAt: z.iso.date(),
    expectedRate: number.nullable().optional(),
  }),
])
const batchRecord = z.object({
  id,
  title: z.string().trim().max(100),
  type: z.enum(["earn", "deduct", "reward", "convert", "comfort"]),
  amount: number.min(1),
})
const entryBatch = z.object({
  op: z.literal("entryBatch"),
  reviewId: id.nullable(),
  newReview: z.object(slot).optional(),
  occurredAt: z.iso.date(),
  included: z.boolean(),
  memo,
  expectedRate: number.nullable(),
  items: z.array(batchRecord).min(1).max(50),
})
const reviewEntries = entryBatch.omit({ newReview: true, items: true }).extend({
  op: z.literal("reviewEntries"),
  reviewId: id,
  items: z
    .array(
      batchRecord.extend({
        type: z.enum(["earn", "deduct", "reward", "convert", "annual", "adjust", "comfort"]),
        amount: number,
        version: z.iso.datetime().optional(),
      }),
    )
    .max(50),
  removed: z.array(z.object({ id, version: z.iso.datetime() })),
})
const mutation = z.union([command, entryBatch, reviewEntries])
export class Rule extends Error {}
function assert(condition: unknown, message = "기록을 찾을 수 없습니다."): asserts condition {
  if (!condition) throw new Rule(message)
}
export async function read(userId: string) {
  return db.transaction(
    async (tx) => {
      const [prefs] = await tx.select().from(settings).where(eq(settings.userId, userId))
      assert(prefs)
      const entries = await tx
        .select()
        .from(transactions)
        .where(eq(transactions.userId, userId))
        .orderBy(desc(transactions.occurredAt), desc(transactions.createdAt))
      const rounds = await tx
        .select()
        .from(reviews)
        .where(eq(reviews.userId, userId))
        .orderBy(desc(reviews.year), desc(reviews.month), desc(reviews.round))
      const list = await tx
        .select()
        .from(leaves)
        .where(eq(leaves.userId, userId))
        .orderBy(desc(leaves.startDate))
      return { prefs, entries, rounds, list }
    },
    { isolationLevel: "repeatable read" },
  )
}
export type Data = Awaited<ReturnType<typeof read>>
export async function write(userId: string, raw: unknown) {
  const parsed = mutation.safeParse(raw)
  assert(parsed.success, "입력값과 날짜, 수량을 확인해 주세요.")
  const mutationData = parsed.data

  async function apply(
    tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
    c: z.output<typeof command>,
  ) {
    if (c.op === "serviceProfile") {
      await tx
        .update(settings)
        .set({ branch: c.branch, enlistmentDate: c.enlistmentDate })
        .where(eq(settings.userId, userId))
      return
    }
    if (c.op === "settings") {
      assert(c.theme || c.rate !== undefined, "변경할 설정을 선택해 주세요.")
      await tx
        .update(settings)
        .set({ theme: c.theme, rate: c.rate })
        .where(eq(settings.userId, userId))
      return
    }
    const [prefs] = await tx.select().from(settings).where(eq(settings.userId, userId))
    assert(prefs)
    if (c.op === "skip") {
      if (!prefs.onboardingCompletedAt && !prefs.onboardingSkippedAt)
        await tx
          .update(settings)
          .set({ onboardingSkippedAt: new Date() })
          .where(eq(settings.userId, userId))
      return
    }
    const all =
      c.op === "opening" || c.op === "entry" || (c.op === "leave" && c.included)
        ? await tx.select().from(transactions).where(eq(transactions.userId, userId))
        : []
    const opening = openingOf(all)
    if (c.op === "opening") {
      assert((opening?.id ?? null) === c.id, "초기 기록이 변경되었어요. 새로고침해 주세요.")
      assert(c.occurredAt <= today(), "기준일은 오늘까지 선택할 수 있어요.")
      const branch = prefs.branch ?? c.branch
      assert(branch, "군 구분을 선택해 주세요.")
      const annual = c.annual ?? opening?.annual ?? 0
      const maxAnnual = annualCapacity(branch, all, opening)
      assert(
        maxAnnual === undefined || annual <= maxAnnual,
        `육군 연가는 총 ${armyAnnualLimit}일이에요. 초기 연가는 ${maxAnnual}일까지 입력할 수 있어요.`,
      )
      const otherDays = totals(all.filter((t) => t.id !== c.id)).rewardAcquired
      assert(
        branch !== "육군" || otherDays + c.reward + c.used <= armyLimit,
        "육군은 기존 지급분과 초기 보유·사용분을 합쳐 16일까지 입력할 수 있어요.",
      )
      // Store the net opening balance and undated usage together. No fictitious leave dates.
      const values = {
        points: c.points,
        reward: c.reward,
        initialUsed: c.used,
        annual,
        comfort: c.comfort ?? opening?.comfort ?? 0,
        occurredAt: c.occurredAt,
      }
      if (opening) {
        await tx
          .update(transactions)
          .set(values)
          .where(and(eq(transactions.userId, userId), eq(transactions.id, opening.id)))
      } else {
        await tx
          .insert(transactions)
          .values({ ...values, userId, type: "initial", title: labels.initial, memo: "" })
      }
      await tx
        .update(settings)
        .set({
          branch,
          onboardingCompletedAt: prefs.onboardingCompletedAt ?? new Date(),
          onboardingSkippedAt: null,
        })
        .where(eq(settings.userId, userId))
      return
    }
    if ((c.op === "entry" || c.op === "leave") && c.included)
      assert(opening, "먼저 초기 기록을 입력해 주세요.")
    const entryWhere = and(eq(transactions.id, c.id), eq(transactions.userId, userId))
    const leaveWhere = and(eq(leaves.id, c.id), eq(leaves.userId, userId))
    const reviewWhere = and(eq(reviews.id, c.id), eq(reviews.userId, userId))
    if (c.op === "delete") {
      if (c.target === "review") await tx.delete(reviews).where(reviewWhere)
      if (c.target === "leave") await tx.delete(leaves).where(leaveWhere)
      if (c.target === "entry") {
        const [old] = await tx.select().from(transactions).where(entryWhere)
        assert(old && !old.leaveId && old.initialUsed === null)
        await tx.delete(transactions).where(entryWhere)
      }
      return
    }
    if (c.op === "review") {
      const { year, month, round, status, reviewDate, memo } = c
      const values = { year, month, round, status, reviewDate, memo }
      if (status === "none") {
        const [linked] = await tx
          .select()
          .from(transactions)
          .where(and(eq(transactions.userId, userId), eq(transactions.reviewId, c.id)))
        assert(!linked, "먼저 회차의 변동 기록을 삭제해 주세요.")
      }
      if (c.edit)
        assert((await tx.update(reviews).set(values).where(reviewWhere).returning()).length)
      else
        assert(
          (
            await tx
              .insert(reviews)
              .values({ ...values, userId, id: c.id })
              .onConflictDoNothing()
              .returning()
          ).length,
          "이미 등록된 회차입니다.",
        )
      return
    }
    if (c.op === "leave") {
      assert(c.startDate <= c.endDate, "종료일을 확인해 주세요.")
      const { startDate, endDate, type, days, status, memo } = c
      assert(!c.included || status === "used", "사용 완료한 휴가만 초기 기록에 포함할 수 있어요.")
      const values = { startDate, endDate, type, days, status, memo, included: c.included }
      if (c.edit) assert((await tx.update(leaves).set(values).where(leaveWhere).returning()).length)
      else await tx.insert(leaves).values({ ...values, userId, id: c.id })
      await tx
        .delete(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.leaveId, c.id)))
      if (status === "used")
        await tx.insert(transactions).values({
          userId,
          leaveId: c.id,
          included: c.included,
          type: `${type}Used`,
          points: 0,
          annual: type === "annual" ? -days : 0,
          reward: type === "reward" ? -days : 0,
          comfort: type === "comfort" ? -days : 0,
          title: memo || leaveLabels[type],
          memo,
          occurredAt: startDate,
        })
      return
    }
    const old = all.find((t) => t.id === c.id)
    if (c.edit) assert(old && !old.leaveId && old.initialUsed === null)
    else assert(!old, "이미 처리된 요청입니다.")
    let reviewId = c.reviewId
    if (c.newReview) {
      assert(!reviewId && !c.edit, "새 회차에 등록할 기록을 확인해 주세요.")
      // A failed first entry must roll back the round as well.
      const [created] = await tx
        .insert(reviews)
        .values({ ...c.newReview, userId, status: "done", memo: "" })
        .onConflictDoNothing()
        .returning({ id: reviews.id })
      assert(created, "이미 등록된 회차입니다. 새로고침해 주세요.")
      reviewId = created.id
    } else if (c.reviewId) {
      const [r] = await tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.userId, userId), eq(reviews.id, c.reviewId)))
      assert(r?.status === "done", "심의를 기록 완료로 저장해 주세요.")
    }
    const { type, amount, memo, occurredAt } = c
    let points = 0,
      annual = 0,
      reward = 0,
      comfort = 0,
      rate = null
    const balance = totals(all.filter((t) => t.id !== c.id))
    const available = rewardStatus(prefs.branch, prefs.rate, balance).missing ?? Infinity
    const included = c.included
    let requestedReward: number | null = null
    let clipped = false
    if (type === "initial") {
      assert(old?.type === "initial" && !included, "설정에서 초기 기록을 관리해 주세요.")
      assert(c.reward <= available, "포상휴가 한도를 초과했어요.")
      points = c.points
      annual = c.annual
      reward = c.reward
      comfort = c.comfort ?? old.comfort
    } else if (type === "convert") {
      const wasConversion = old?.type === "convert"
      rate = wasConversion ? old.rate : prefs.rate
      assert(rate, "설정에서 전환 기준을 등록해 주세요.")
      if (!wasConversion)
        assert(c.expectedRate === rate, "전환 기준이 변경되었습니다. 새로고침해 주세요.")
      assert(amount > 0, "전환할 일수를 확인해 주세요.")
      const cost = rate * amount
      assert(cost <= 2147483647, "한 번에 전환할 수 있는 점수를 초과했어요.")
      if (!included && (!wasConversion || old.included || amount > old.reward)) {
        assert(amount <= available, `육군 포상휴가 ${armyLimit}일 한도를 초과했어요.`)
        assert(balance.points >= cost, "보유 상점이 부족합니다.")
      }
      points = -cost
      reward = amount
    } else {
      assert(type === "adjust" ? amount !== 0 : amount > 0, "수량을 확인해 주세요.")
      if (type === "annual") annual = amount
      else if (type === "comfort") comfort = amount
      else if (type === "reward") {
        requestedReward = amount
        // Editing a note must never re-credit previously discarded days.
        const unchanged =
          old?.type === "reward" && !old.included && (old.requestedReward ?? old.reward) === amount
        reward = included ? amount : unchanged ? old.reward : Math.min(available, amount)
        clipped = !unchanged && amount > reward
      } else points = type === "deduct" ? -amount : amount
    }
    if (annual > 0 && !included) {
      const availableAnnual = annualCapacity(prefs.branch, all, old)
      assert(
        availableAnnual === undefined || annual <= availableAnnual,
        `육군 연가는 총 ${armyAnnualLimit}일이에요. 이번에 반영할 수 있는 연가는 ${availableAnnual}일이에요.`,
      )
    }
    const values = {
      type,
      title: c.title || labels[type],
      requestedReward,
      included,
      reviewId,
      memo,
      occurredAt,
      points,
      annual,
      reward,
      comfort,
      rate,
    }
    if (c.edit) await tx.update(transactions).set(values).where(entryWhere)
    else await tx.insert(transactions).values({ ...values, id: c.id, userId })
    if (clipped)
      return reward
        ? `육군 한도 ${armyLimit}일에 도달해 지급 ${requestedReward}일 중 ${reward}일만 반영했어요.`
        : `육군 한도 ${armyLimit}일을 이미 채워 지급 ${requestedReward}일은 내역만 저장했어요.`
  }

  return db.transaction(async (tx) => {
    // Serialize every change to one user's ledger, including a batch.
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update")
    assert(user)
    if (mutationData.op !== "entryBatch" && mutationData.op !== "reviewEntries")
      return apply(tx, mutationData)

    const { items, occurredAt, included, memo, expectedRate } = mutationData
    const newReview = mutationData.op === "entryBatch" ? mutationData.newReview : undefined
    let { reviewId } = mutationData
    if (newReview) {
      assert(!reviewId, "새 회차에 등록할 기록을 확인해 주세요.")
      const [created] = await tx
        .insert(reviews)
        .values({ ...newReview, userId, status: "done", memo: "" })
        .onConflictDoNothing()
        .returning({ id: reviews.id })
      assert(created, "이미 등록된 회차입니다. 새로고침해 주세요.")
      reviewId = created.id
    }

    const existing = new Map<string, typeof transactions.$inferSelect>()
    if (mutationData.op === "reviewEntries") {
      const [review] = await tx
        .select()
        .from(reviews)
        .where(and(eq(reviews.userId, userId), eq(reviews.id, mutationData.reviewId)))
      assert(review?.status === "done", "심의를 기록 완료로 저장해 주세요.")
      const records = await tx
        .select()
        .from(transactions)
        .where(
          and(eq(transactions.userId, userId), eq(transactions.reviewId, mutationData.reviewId)),
        )
      for (const record of records) {
        if (!record.leaveId && record.initialUsed === null) existing.set(record.id, record)
      }

      const changes = [...mutationData.removed, ...mutationData.items]
      assert(new Set(changes.map(({ id }) => id)).size === changes.length, "중복된 내역이 있어요.")
      for (const { id, version } of changes) {
        if (version) {
          assert(
            existing.get(id)?.updatedAt.toISOString() === version,
            "심의 내역이 변경되었어요. 창을 닫고 다시 열어 주세요.",
          )
        }
      }
      for (const { id } of mutationData.removed) {
        await apply(tx, { op: "delete", target: "entry", id })
      }
    }
    const warnings: string[] = []
    for (const item of items) {
      const old = "version" in item && item.version ? existing.get(item.id) : undefined
      if (item.type === "annual" || item.type === "adjust")
        assert(old?.type === item.type, "기존 내역의 유형을 확인해 주세요.")

      const warning = await apply(tx, {
        ...item,
        op: "entry",
        edit: !!old,
        occurredAt: old?.occurredAt ?? occurredAt,
        reviewId,
        included: old?.included ?? included,
        memo: old?.memo ?? memo,
        expectedRate,
        points: 0,
        annual: 0,
        reward: 0,
      })
      if (warning) warnings.push(warning)
    }
    return warnings.length ? warnings.join(" ") : undefined
  })
}
