import { z } from "zod"
import { and, eq, desc } from "drizzle-orm"
import { db } from "./db"
import { leaves, reviews, transactions, settings, users } from "./schema"
import { totals, labels } from "./model"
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
const command = z.discriminatedUnion("op", [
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
    type: z.enum(["annual", "reward"]),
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
    reviewId: id.nullable().default(null),
    title: z.string().trim().max(100).default(""),
    type: z.enum(["initial", "earn", "deduct", "adjust", "convert", "annual", "reward"]),
    amount: number.default(1),
    points: number.min(0).default(0),
    annual: number.min(0).default(0),
    reward: number.min(0).default(0),
    occurredAt: z.iso.date(),
    expectedRate: number.nullable().optional(),
  }),
])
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
  const parsed = command.safeParse(raw)
  assert(parsed.success, "입력값과 날짜, 수량을 확인해 주세요.")
  const c = parsed.data
  return db.transaction(async (tx) => {
    // Serialize every change to one user's ledger, including corrections and deletes.
    const [user] = await tx
      .select({ id: users.id })
      .from(users)
      .where(eq(users.id, userId))
      .for("update")
    assert(user)
    if (c.op === "settings") {
      assert(c.theme || c.rate !== undefined, "변경할 설정을 선택해 주세요.")
      await tx
        .update(settings)
        .set({ theme: c.theme, rate: c.rate })
        .where(eq(settings.userId, userId))
      return
    }
    const entryWhere = and(eq(transactions.id, c.id), eq(transactions.userId, userId))
    const leaveWhere = and(eq(leaves.id, c.id), eq(leaves.userId, userId))
    const reviewWhere = and(eq(reviews.id, c.id), eq(reviews.userId, userId))
    if (c.op === "delete") {
      if (c.target === "review") await tx.delete(reviews).where(reviewWhere)
      if (c.target === "leave") await tx.delete(leaves).where(leaveWhere)
      if (c.target === "entry") {
        const [old] = await tx.select().from(transactions).where(entryWhere)
        assert(old && !old.leaveId)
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
      const values = { startDate, endDate, type, days, status, memo }
      if (c.edit) assert((await tx.update(leaves).set(values).where(leaveWhere).returning()).length)
      else await tx.insert(leaves).values({ ...values, userId, id: c.id })
      await tx
        .delete(transactions)
        .where(and(eq(transactions.userId, userId), eq(transactions.leaveId, c.id)))
      if (status === "used")
        await tx.insert(transactions).values({
          userId,
          leaveId: c.id,
          type: type === "annual" ? "annualUsed" : "rewardUsed",
          points: 0,
          annual: type === "annual" ? -days : 0,
          reward: type === "reward" ? -days : 0,
          title: memo || (type === "annual" ? "연가" : "포상휴가"),
          memo,
          occurredAt: startDate,
        })
      return
    }
    const [old] = await tx.select().from(transactions).where(entryWhere)
    if (c.edit) assert(old && !old.leaveId)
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
      rate = null
    if (type === "initial") ({ points, annual, reward } = c)
    else if (type === "convert") {
      if (old?.type === "convert") rate = old.rate
      else {
        const [prefs] = await tx.select().from(settings).where(eq(settings.userId, userId))
        rate = prefs.rate
        assert(rate, "설정에서 전환 기준을 등록해 주세요.")
        assert(c.expectedRate === rate, "전환 기준이 변경되었습니다. 새로고침해 주세요.")
        const all = await tx.select().from(transactions).where(eq(transactions.userId, userId))
        assert(totals(all).points - (old?.points ?? 0) >= rate, "보유 상점이 부족합니다.")
      }
      points = -rate!
      reward = 1
    } else {
      assert(type === "adjust" ? amount !== 0 : amount > 0, "수량을 확인해 주세요.")
      if (type === "annual") annual = amount
      else if (type === "reward") reward = amount
      else points = type === "deduct" ? -amount : amount
    }
    const values = {
      type,
      title: c.title || labels[type],
      reviewId,
      memo,
      occurredAt,
      points,
      annual,
      reward,
      rate,
    }
    if (c.edit) await tx.update(transactions).set(values).where(entryWhere)
    else await tx.insert(transactions).values({ ...values, id: c.id, userId })
  })
}
