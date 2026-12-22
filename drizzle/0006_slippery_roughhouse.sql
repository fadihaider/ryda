CREATE TABLE "segment_efforts" (
	"user_id" text NOT NULL,
	"id" text NOT NULL,
	"activity_id" bigint NOT NULL,
	"segment_id" text NOT NULL,
	"name" text NOT NULL,
	"city" text,
	"distance_meters" real NOT NULL,
	"mean_grade" real NOT NULL,
	"climb_category" integer DEFAULT 0 NOT NULL,
	"started_at_local" text NOT NULL,
	"elapsed_seconds" integer NOT NULL,
	"moving_seconds" integer NOT NULL,
	"mean_heart_rate" real,
	"max_heart_rate" real,
	CONSTRAINT "segment_efforts_user_id_id_pk" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "rider_settings" ADD COLUMN "max_hr" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "rider_settings" ADD COLUMN "resting_hr" integer DEFAULT 55 NOT NULL;--> statement-breakpoint
ALTER TABLE "rider_settings" ADD COLUMN "sex" text DEFAULT 'M' NOT NULL;--> statement-breakpoint
ALTER TABLE "rides" ADD COLUMN "load_source" text DEFAULT 'power' NOT NULL;--> statement-breakpoint
ALTER TABLE "rides" ADD COLUMN "analysis_key" text;--> statement-breakpoint
ALTER TABLE "strava_activities" ADD COLUMN "average_watts" real;--> statement-breakpoint
ALTER TABLE "strava_activities" ADD COLUMN "listed_at" timestamp DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "strava_activities" ADD COLUMN "efforts_synced_at" timestamp;--> statement-breakpoint
ALTER TABLE "segment_efforts" ADD CONSTRAINT "segment_efforts_user_id_activity_id_strava_activities_user_id_activity_id_fk" FOREIGN KEY ("user_id","activity_id") REFERENCES "public"."strava_activities"("user_id","activity_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "segment_efforts_segment_idx" ON "segment_efforts" USING btree ("user_id","segment_id");--> statement-breakpoint
-- Read the activity list once more, to fill in average_watts for rides already known.
UPDATE "strava_connections" SET "list_page" = 1, "list_complete" = false;
