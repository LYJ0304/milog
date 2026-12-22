import { branches } from "./model"
import {
  pgTable,
  boolean,
  uniqueIndex,
  uuid,
  integer,
  text,
  date,
  timestamp,
  unique,
  check,
  index,
  pgEnum,
  foreignKey,
} from "drizzle-orm/pg-core"
import { sql } from "drizzle-orm"
const base = () => ({
  id: uuid().defaultRandom().primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .defaultNow()
    .notNull()
    .$onUpdate(() => new Date()),
})
export const users = pgTable("users", {
  ...base(),
  username: text().unique().notNull(),
  name: text(),
  passwordHash: text("password_hash").notNull(),
})
const owner = () =>
  uuid("user_id")
    .references(() => users.id, { onDelete: "cascade" })
    .notNull()
export const settings = pgTable(
  "settings",
  {
    ...base(),
    userId: owner().unique(),
    onboardingCompletedAt: timestamp("onboarding_completed_at", { withTimezone: true }),
    onboardingSkippedAt: timestamp("onboarding_skipped_at", { withTimezone: true }),
    branch: text({ enum: branches }),
    enlistmentDate: date("enlistment_date"),
    rate: integer("points_per_reward_leave").default(10),
    theme: text().default("light").notNull(),
  },
  (t) => [check("valid_settings", sql`${t.rate}>0 and ${t.theme} in ('light','dark')`)],
)
export const reviews = pgTable(
  "reviews",
  {
    ...base(),
    userId: owner(),
    year: integer().notNull(),
    month: integer().notNull(),
    round: integer().notNull(),
    status: text().notNull(),
    reviewDate: date("review_date"),
    memo: text().notNull(),
  },
  (t) => [
    unique().on(t.userId, t.year, t.month, t.round),
    unique().on(t.userId, t.id),
    check(
      "slot",
      sql`${t.month} between 1 and 12 and ${t.round} in (1,2) and ${t.status} in ('done','none')`,
    ),
  ],
)
export const leaves = pgTable(
  "leaves",
  {
    ...base(),
    userId: owner(),
    type: text({ enum: ["annual", "reward", "comfort"] }).notNull(),
    status: text().notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    included: boolean("included_in_initial_balance").notNull().default(false),
    days: integer().notNull(),
    memo: text().notNull(),
  },
  (t) => [
    unique().on(t.userId, t.id),
    check(
      "valid_leave",
      sql`${t.days}>0 and ${t.startDate}<=${t.endDate} and ${t.type} in ('annual','reward','comfort') and ${t.status} in ('planned','used','cancelled')`,
    ),
  ],
)
export const kind = pgEnum("kind", [
  "initial",
  "earn",
  "deduct",
  "adjust",
  "convert",
  "annual",
  "reward",
  "annualUsed",
  "rewardUsed",
  "comfort",
  "comfortUsed",
])
export const transactions = pgTable(
  "transactions",
  {
    ...base(),
    userId: owner(),
    reviewId: uuid("review_id"),
    leaveId: uuid("leave_id").unique(),
    type: kind().notNull(),
    title: text().notNull(),
    points: integer("points_delta").notNull(),
    annual: integer("annual_leave_delta").notNull(),
    reward: integer("reward_leave_delta").notNull(),
    comfort: integer("comfort_leave_delta").notNull().default(0),
    included: boolean("included_in_initial_balance").notNull().default(false),
    initialUsed: integer("initial_reward_used"),
    requestedReward: integer("requested_reward_days"),
    rate: integer("conversion_rate"),
    memo: text().notNull(),
    occurredAt: date("occurred_at").notNull(),
  },
  (t) => [
    uniqueIndex("one_opening_per_user")
      .on(t.userId)
      .where(sql`${t.initialUsed} is not null`),
    check(
      "valid_opening",
      sql`${t.initialUsed} is null or (${t.initialUsed}>=0 and ${t.type}='initial' and not ${t.included} and ${t.reviewId} is null)`,
    ),
    check(
      "valid_grant",
      sql`${t.requestedReward} is null or (${t.type}='reward' and ${t.requestedReward}>0 and ${t.reward} between 0 and ${t.requestedReward})`,
    ),
    index().on(t.userId, t.occurredAt),
    index().on(t.reviewId),
    foreignKey({
      columns: [t.userId, t.reviewId],
      foreignColumns: [reviews.userId, reviews.id],
    }).onDelete("cascade"),
    foreignKey({
      columns: [t.userId, t.leaveId],
      foreignColumns: [leaves.userId, leaves.id],
    }).onDelete("cascade"),
    check(
      "conversion",
      sql`(${t.type}='convert' and ${t.rate} is not null and ${t.rate}>0 and ${t.points}::bigint=-${t.rate}::bigint * ${t.reward} and ${t.reward}>0 and ${t.annual}=0 and ${t.comfort}=0) or (${t.type}<>'convert' and ${t.rate} is null)`,
    ),
  ],
)
