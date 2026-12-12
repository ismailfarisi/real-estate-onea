ALTER TABLE "areas" ADD COLUMN "latitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "areas" ADD COLUMN "longitude" numeric(9, 6);--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "video_url" varchar(500);--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "tour_url" varchar(500);--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "floor_plans" jsonb DEFAULT '[]'::jsonb NOT NULL;