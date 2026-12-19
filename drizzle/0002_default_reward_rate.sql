ALTER TABLE "settings" ALTER COLUMN "points_per_reward_leave" SET DEFAULT 10;
--> statement-breakpoint
UPDATE "settings"
SET "points_per_reward_leave" = DEFAULT, "updated_at" = now()
WHERE "points_per_reward_leave" IS NULL;
