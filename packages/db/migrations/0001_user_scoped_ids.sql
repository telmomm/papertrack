-- Entity ids are chosen by clients, so they are unique per user only: the
-- primary key becomes (user_id, id). The old single-column keys had the
-- default PostgreSQL names.
ALTER TABLE "editorial_events" DROP CONSTRAINT "editorial_events_pkey";--> statement-breakpoint
ALTER TABLE "tracking_snapshots" DROP CONSTRAINT "tracking_snapshots_pkey";--> statement-breakpoint
ALTER TABLE "submissions" DROP CONSTRAINT "submissions_pkey";--> statement-breakpoint
ALTER TABLE "manuscripts" DROP CONSTRAINT "manuscripts_pkey";--> statement-breakpoint
ALTER TABLE "manuscripts" ADD CONSTRAINT "manuscripts_user_id_id_pk" PRIMARY KEY("user_id","id");--> statement-breakpoint
ALTER TABLE "submissions" ADD CONSTRAINT "submissions_user_id_id_pk" PRIMARY KEY("user_id","id");--> statement-breakpoint
ALTER TABLE "editorial_events" ADD CONSTRAINT "editorial_events_user_id_id_pk" PRIMARY KEY("user_id","id");--> statement-breakpoint
ALTER TABLE "tracking_snapshots" ADD CONSTRAINT "tracking_snapshots_user_id_id_pk" PRIMARY KEY("user_id","id");
