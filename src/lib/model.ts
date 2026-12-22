export const branches = ["육군", "해군", "공군"] as const
import type { transactions, leaves, reviews } from "./schema"
export type Entry = typeof transactions.$inferSelect
export type Leave = typeof leaves.$inferSelect
export type Review = typeof reviews.$inferSelect
export const leaveLabels = { annual: "연가", reward: "포상휴가", comfort: "위로휴가" } as const
export const labels = {
  earn: "상점 획득",
  deduct: "벌점",
  adjust: "상점 조정",
  convert: "포상휴가 전환",
  annual: "연가 지급",
  reward: "포상휴가 지급",
  comfort: "위로휴가 지급",
  initial: "초기 보유량",
  annualUsed: "연가 사용",
  rewardUsed: "포상휴가 사용",
  comfortUsed: "위로휴가 사용",
}
export const statuses = { planned: "예정", used: "사용 완료", cancelled: "취소" }
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date())
const serviceMonths = { 육군: 18, 해군: 20, 공군: 21 } satisfies Record<
  (typeof branches)[number],
  number
>

export function expectedDischargeDate(
  branch: (typeof branches)[number] | null,
  enlistmentDate: string | null,
) {
  if (!branch || !enlistmentDate) return null

  const discharge = new Date(enlistmentDate)
  const entryDay = discharge.getUTCDate()
  discharge.setUTCDate(1)
  discharge.setUTCMonth(discharge.getUTCMonth() + serviceMonths[branch])
  const targetMonth = discharge.getUTCMonth()
  discharge.setUTCDate(entryDay)
  // If the target month lacks the entry day, service ends on its last day.
  discharge.setUTCDate(discharge.getUTCMonth() === targetMonth ? entryDay - 1 : 0)
  return discharge.toISOString().slice(0, 10)
}

export function daysUntilDischarge(
  branch: (typeof branches)[number] | null,
  enlistmentDate: string | null,
  date: string,
) {
  const discharge = expectedDischargeDate(branch, enlistmentDate)
  return discharge ? (Date.parse(discharge) - Date.parse(date)) / 86_400_000 : null
}

export function reviewOverlapsService(
  slot: Slot,
  reviewDate: string | null | undefined,
  enlistmentDate: string,
  dischargeDate: string,
) {
  if (reviewDate) return enlistmentDate <= reviewDate && reviewDate <= dischargeDate

  const month = `${slot.year}-${String(slot.month).padStart(2, "0")}`
  const firstDay = slot.round === 1 ? `${month}-01` : `${month}-16`
  const lastDay = new Date(`${month}-01`)
  lastDay.setUTCMonth(lastDay.getUTCMonth() + 1, 0)
  const end = slot.round === 1 ? `${month}-15` : lastDay.toISOString().slice(0, 10)
  return firstDay <= dischargeDate && end >= enlistmentDate
}

export function slots(year: number, list: Review[]) {
  return Array.from({ length: 24 }, (_, i) => {
    const month = 12 - Math.floor(i / 2),
      round = 2 - (i % 2)
    return {
      year,
      month,
      round,
      review: list.find((r) => r.year === year && r.month === month && r.round === round),
    }
  })
}
export const armyLimit = 16
export const armyAnnualLimit = 24

// Leave usage never restores the grant allowance. Preserve pre-existing over-limit records on unrelated edits.
export function annualCapacity(branch: string | null, entries: Entry[], editing?: Entry) {
  if (branch !== "육군") return undefined
  const granted = entries.reduce(
    (days, t) => (t.included || t.id === editing?.id ? days : days + Math.max(0, t.annual)),
    0,
  )
  return Math.max(armyAnnualLimit - granted, editing && !editing.included ? editing.annual : 0)
}

export function totals(allEntries: Entry[], allLeaves: Leave[] = []) {
  const entries = allEntries.filter((t) => !t.included)
  const list = allLeaves.filter((l) => !l.included)
  const initialUsed = entries.reduce((sum, t) => sum + (t.initialUsed ?? 0), 0)
  const rewardAcquired = initialUsed + entries.reduce((sum, t) => sum + Math.max(0, t.reward), 0)
  const rewardUsed =
    initialUsed +
    list.reduce((sum, l) => sum + (l.type === "reward" && l.status === "used" ? l.days : 0), 0)
  const sum = (key: "points" | keyof typeof leaveLabels) => entries.reduce((s, t) => s + t[key], 0)
  const annual = sum("annual"),
    reward = sum("reward"),
    comfort = sum("comfort"),
    remaining = annual + reward + comfort
  const days = (status: string) => list.reduce((s, l) => s + (l.status === status ? l.days : 0), 0)
  return {
    points: sum("points"),
    annual,
    reward,
    comfort,
    remaining,
    earned: entries.reduce((s, t) => s + (t.type === "earn" ? t.points : 0), 0),
    initialUsed,
    rewardAcquired,
    rewardUsed,
    used: initialUsed + days("used"),
    planned: days("planned"),
    available: remaining - days("planned"),
  }
}

export function rewardStatus(
  branch: string | null,
  rate: number | null,
  balance: ReturnType<typeof totals>,
) {
  const { points, rewardAcquired } = balance
  const limit = branch === "육군" ? armyLimit : null
  const missing = limit === null ? null : Math.max(0, limit - rewardAcquired)
  const convertible = rate
    ? Math.min(missing ?? Infinity, Math.max(0, Math.floor(points / rate)))
    : 0
  const target = limit && rate ? limit * rate : null
  const equivalent =
    target && rate
      ? missing === 0
        ? target
        : Math.min(target, Math.max(0, rewardAcquired * rate + points))
      : null
  return {
    limit,
    missing,
    convertible,
    target,
    equivalent,
    needed:
      missing !== null && rate ? (missing === 0 ? 0 : Math.max(0, missing * rate - points)) : null,
  }
}
export function openingOf(entries: Entry[]) {
  return entries.find((t) => t.initialUsed != null)
}
export type Slot = Pick<Review, "year" | "month" | "round">
export const roundName = (slot: Slot) => `${slot.month}월 ${slot.round}차`
export function koreanDate(value: string, year?: number) {
  const [y, m, d] = value.split("-").map(Number)
  return (y === year ? "" : y + "년 ") + m + "월 " + d + "일"
}
export function leaveRange(leave: Leave, year: number) {
  const start = koreanDate(leave.startDate, year)
  if (leave.startDate === leave.endDate) return start
  return (
    start +
    " – " +
    (leave.startDate.slice(0, 7) === leave.endDate.slice(0, 7)
      ? Number(leave.endDate.slice(-2)) + "일"
      : koreanDate(leave.endDate, Number(leave.startDate.slice(0, 4))))
  )
}
function signed(n: number) {
  return n > 0 ? "+" + n : String(n)
}
export function changes(items: Entry[]) {
  const { points, annual, reward, comfort } = totals(items)
  if (items.length && items.every((t) => t.included)) return "초기값 포함"
  if (items.length && items.every((t) => t.type === "reward") && !reward) return "0일"
  return (
    [
      items.some((t) => !t.included && t.points !== 0) && signed(points) + "점",
      annual && "연가 " + signed(annual) + "일",
      reward && "포상 " + signed(reward) + "일",
      comfort && "위로휴가 " + signed(comfort) + "일",
    ]
      .filter(Boolean)
      .join(" · ") || (items.length ? "0점" : "")
  )
}
