ALTER TABLE "leaves" ADD COLUMN "included_in_initial_balance" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "onboarding_completed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "onboarding_skipped_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "included_in_initial_balance" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "initial_reward_used" integer;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "requested_reward_days" integer;--> statement-breakpoint
CREATE UNIQUE INDEX "one_opening_per_user" ON "transactions" USING btree ("user_id") WHERE "transactions"."initial_reward_used" is not null;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "valid_opening" CHECK ("transactions"."initial_reward_used" is null or ("transactions"."initial_reward_used">=0 and "transactions"."type"='initial' and not "transactions"."included_in_initial_balance" and "transactions"."review_id" is null));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "valid_grant" CHECK ("transactions"."requested_reward_days" is null or ("transactions"."type"='reward' and "transactions"."requested_reward_days">0 and "transactions"."reward_leave_delta" between 0 and "transactions"."requested_reward_days"));
--> statement-breakpoint
-- Adopt the first standalone opening row without changing existing deltas.
UPDATE "transactions" SET "initial_reward_used" = 0
WHERE "id" IN (
  SELECT DISTINCT ON ("user_id") "id" FROM "transactions"
  WHERE "type" = 'initial' AND "review_id" IS NULL AND "leave_id" IS NULL
  ORDER BY "user_id", "created_at", "id"
);
--> statement-breakpoint
UPDATE "settings" AS s SET "onboarding_completed_at" = now()
WHERE EXISTS (SELECT 1 FROM "transactions" WHERE user_id = s.user_id)
   OR EXISTS (SELECT 1 FROM "leaves" WHERE user_id = s.user_id)
   OR EXISTS (SELECT 1 FROM "reviews" WHERE user_id = s.user_id);
