CREATE TABLE "portal_accounts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"portal_id" text NOT NULL,
	"site_url" text,
	"label" text,
	"username_hint" text NOT NULL,
	"credentials_sealed" text NOT NULL,
	"session_sealed" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"attention_reason" text,
	"status_message" text,
	"last_verified_at" timestamp with time zone,
	"test_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "tracking_url_sealed" text;--> statement-breakpoint
ALTER TABLE "submissions" ADD COLUMN "tracking_url_host" text;--> statement-breakpoint
ALTER TABLE "portal_accounts" ADD CONSTRAINT "portal_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "portal_accounts_user_idx" ON "portal_accounts" USING btree ("user_id");--> statement-breakpoint
-- Tracking links were stored in clear until now. They cannot be sealed in SQL
-- (only the api holds the public key), so refuse to drop any: an installation
-- with stored links must re-enter them. (No installation had any.)
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM "submissions" WHERE "tracking_url" IS NOT NULL) THEN
    RAISE EXCEPTION 'submissions.tracking_url holds tracking links: export them before upgrading';
  END IF;
END $$;--> statement-breakpoint
ALTER TABLE "submissions" DROP COLUMN "tracking_url";
