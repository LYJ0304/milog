CREATE TYPE "public"."kind" AS ENUM('initial', 'earn', 'deduct', 'adjust', 'convert', 'annual', 'reward', 'annualUsed', 'rewardUsed');--> statement-breakpoint
CREATE TABLE "leaves" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" text NOT NULL,
	"status" text NOT NULL,
	"start_date" date NOT NULL,
	"end_date" date NOT NULL,
	"days" integer NOT NULL,
	"memo" text NOT NULL,
	CONSTRAINT "leaves_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "valid_leave" CHECK ("leaves"."days">0 and "leaves"."start_date"<="leaves"."end_date" and "leaves"."type" in ('annual','reward') and "leaves"."status" in ('planned','used','cancelled'))
);
--> statement-breakpoint
CREATE TABLE "reviews" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"year" integer NOT NULL,
	"month" integer NOT NULL,
	"round" integer NOT NULL,
	"status" text NOT NULL,
	"review_date" date,
	"memo" text NOT NULL,
	CONSTRAINT "reviews_user_id_year_month_round_unique" UNIQUE("user_id","year","month","round"),
	CONSTRAINT "reviews_user_id_id_unique" UNIQUE("user_id","id"),
	CONSTRAINT "slot" CHECK ("reviews"."month" between 1 and 12 and "reviews"."round" in (1,2) and "reviews"."status" in ('done','none'))
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"points_per_reward_leave" integer,
	"theme" text DEFAULT 'light' NOT NULL,
	CONSTRAINT "settings_user_id_unique" UNIQUE("user_id"),
	CONSTRAINT "valid_settings" CHECK ("settings"."points_per_reward_leave">0 and "settings"."theme" in ('light','dark'))
);
--> statement-breakpoint
CREATE TABLE "transactions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" uuid NOT NULL,
	"review_id" uuid,
	"leave_id" uuid,
	"type" "kind" NOT NULL,
	"title" text NOT NULL,
	"points_delta" integer NOT NULL,
	"annual_leave_delta" integer NOT NULL,
	"reward_leave_delta" integer NOT NULL,
	"conversion_rate" integer,
	"memo" text NOT NULL,
	"occurred_at" date NOT NULL,
	CONSTRAINT "transactions_leave_id_unique" UNIQUE("leave_id"),
	CONSTRAINT "conversion" CHECK (("transactions"."type"='convert' and "transactions"."conversion_rate" is not null and "transactions"."conversion_rate">0 and "transactions"."points_delta"=-"transactions"."conversion_rate" and "transactions"."reward_leave_delta"=1 and "transactions"."annual_leave_delta"=0) or ("transactions"."type"<>'convert' and "transactions"."conversion_rate" is null))
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"username" text NOT NULL,
	"password_hash" text NOT NULL,
	CONSTRAINT "users_username_unique" UNIQUE("username")
);
--> statement-breakpoint
ALTER TABLE "leaves" ADD CONSTRAINT "leaves_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reviews" ADD CONSTRAINT "reviews_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_review_id_reviews_user_id_id_fk" FOREIGN KEY ("user_id","review_id") REFERENCES "public"."reviews"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "transactions" ADD CONSTRAINT "transactions_user_id_leave_id_leaves_user_id_id_fk" FOREIGN KEY ("user_id","leave_id") REFERENCES "public"."leaves"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "transactions_user_id_occurred_at_index" ON "transactions" USING btree ("user_id","occurred_at");--> statement-breakpoint
CREATE INDEX "transactions_review_id_index" ON "transactions" USING btree ("review_id");