ALTER TYPE "public"."kind" ADD VALUE 'comfort';--> statement-breakpoint
ALTER TYPE "public"."kind" ADD VALUE 'comfortUsed';--> statement-breakpoint
ALTER TABLE "leaves" DROP CONSTRAINT "valid_leave";--> statement-breakpoint
ALTER TABLE "transactions" DROP CONSTRAINT "conversion";--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "comfort_leave_delta" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "leaves" ADD CONSTRAINT "valid_leave" CHECK ("leaves"."days">0 and "leaves"."start_date"<="leaves"."end_date" and "leaves"."type" in ('annual','reward','comfort') and "leaves"."status" in ('planned','used','cancelled'));--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "conversion" CHECK (("transactions"."type"='convert' and "transactions"."conversion_rate" is not null and "transactions"."conversion_rate">0 and "transactions"."points_delta"::bigint=-"transactions"."conversion_rate"::bigint * "transactions"."reward_leave_delta" and "transactions"."reward_leave_delta">0 and "transactions"."annual_leave_delta"=0 and "transactions"."comfort_leave_delta"=0) or ("transactions"."type"<>'convert' and "transactions"."conversion_rate" is null));