export const branches = ["육군", "해군", "공군"] as const
import type { transactions, leaves, reviews } from "./schema"
export type Entry = typeof transactions.$inferSelect
export type Leave = typeof leaves.$inferSelect
export type Review = typeof reviews.$inferSelect
export const labels = {
  earn: "상점 획득",
  deduct: "벌점",
  adjust: "상점 조정",
  convert: "포상휴가 전환",
  annual: "연가 지급",
  reward: "포상휴가 지급",
  initial: "초기 보유량",
  annualUsed: "연가 사용",
  rewardUsed: "포상휴가 사용",
}
export const statuses = { planned: "예정", used: "사용 완료", cancelled: "취소" }
export const today = () =>
  new Intl.DateTimeFormat("sv-SE", { timeZone: "Asia/Seoul" }).format(new Date())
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
export function totals(entries: Entry[], list: Leave[] = []) {
  const sum = (key: "points" | "annual" | "reward") => entries.reduce((s, t) => s + t[key], 0)
  const annual = sum("annual"),
    reward = sum("reward"),
    remaining = annual + reward
  const days = (status: string) => list.reduce((s, l) => s + (l.status === status ? l.days : 0), 0)
  return {
    points: sum("points"),
    annual,
    reward,
    remaining,
    earned: entries.reduce((s, t) => s + (t.type === "earn" ? t.points : 0), 0),
    used: days("used"),
    planned: days("planned"),
    available: remaining - days("planned"),
  }
}
