CREATE TABLE "submission_checks" (
	"user_id" uuid NOT NULL,
	"submission_id" text NOT NULL,
	"next_check_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_checked_at" timestamp with time zone,
	"last_success_at" timestamp with time zone,
	"last_error_code" text,
	"last_error_message" text,
	"failures" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "submission_checks_user_id_submission_id_pk" PRIMARY KEY("user_id","submission_id")
);
--> statement-breakpoint
ALTER TABLE "submission_checks" ADD CONSTRAINT "submission_checks_submission_fk" FOREIGN KEY ("user_id","submission_id") REFERENCES "public"."submissions"("user_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "submission_checks_next_idx" ON "submission_checks" USING btree ("next_check_at");