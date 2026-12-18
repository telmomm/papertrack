CREATE TABLE "editorial_events" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"submission_id" text NOT NULL,
	"event_type" text,
	"raw_status" text,
	"occurred_at" text,
	"observed_at" timestamp with time zone NOT NULL,
	"source_type" text NOT NULL,
	"source_reference" text,
	"confidence" text NOT NULL,
	"idempotency_key" text NOT NULL,
	"note" text,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	CONSTRAINT "editorial_events_idempotency_key" UNIQUE("user_id","idempotency_key")
);
--> statement-breakpoint
CREATE TABLE "manuscripts" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"title" text,
	"short_title" text,
	"authors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"doi" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "manuscripts_user_id_key" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "submissions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"manuscript_id" text NOT NULL,
	"journal_name" text,
	"publisher_id" text,
	"platform_id" text,
	"submission_reference" text,
	"submitted_at" text,
	"tracking_url" text,
	"created_at" timestamp with time zone NOT NULL,
	"updated_at" timestamp with time zone NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "submissions_user_id_key" UNIQUE("user_id","id")
);
--> statement-breakpoint
CREATE TABLE "tracking_snapshots" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"submission_id" text NOT NULL,
	"connector_id" text NOT NULL,
	"observed_at" timestamp with time zone NOT NULL,
	"raw_status" text,
	"normalized_status" text,
	"source_type" text NOT NULL,
	"confidence" text NOT NULL,
	"evidence" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"orcid" text NOT NULL,
	"display_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_login_at" timestamp with time zone,
	CONSTRAINT "users_orcid_unique" UNIQUE("orcid")
);
--> statement-breakpoint
ALTER TABLE "editorial_events" ADD CONSTRAINT "editorial_events_submission_fk" FOREIGN KEY ("user_id","submission_id") REFERENCES "public"."submissions"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_manuscript_fk" FOREIGN KEY ("user_id","manuscript_id") REFERENCES "public"."manuscripts"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tracking_snapshots" ADD CONSTRAINT "tracking_snapshots_submission_fk" FOREIGN KEY ("user_id","submission_id") REFERENCES "public"."submissions"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "editorial_events_submission_idx" ON "editorial_events" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expiry_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "submissions_manuscript_idx" ON "submissions" USING btree ("manuscript_id");--> statement-breakpoint
CREATE INDEX "tracking_snapshots_submission_idx" ON "tracking_snapshots" USING btree ("submission_id","observed_at");