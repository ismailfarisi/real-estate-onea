CREATE TABLE "inventory_batches" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"state" varchar(20) NOT NULL,
	"file_name" varchar(200),
	"row_count" integer NOT NULL,
	"problems" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"columns" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"seen_units" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"fingerprint" varchar(64) NOT NULL,
	"created_by_id" uuid,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_changes" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"batch_id" uuid NOT NULL,
	"unit_id" uuid,
	"kind" varchar(20) NOT NULL,
	"code" varchar(40) NOT NULL,
	"building" varchar(160),
	"before" jsonb,
	"after" jsonb NOT NULL,
	"warning" varchar(300),
	"state" varchar(20) DEFAULT 'waiting' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "inventory_sources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"name" varchar(160) NOT NULL,
	"developer" varchar(160),
	"project_id" uuid,
	"area_id" uuid,
	"provider" varchar(30) DEFAULT 'upload' NOT NULL,
	"feed_url" varchar(1000),
	"feed_token" text,
	"every_hours" integer DEFAULT 24 NOT NULL,
	"full_list" boolean DEFAULT true NOT NULL,
	"stale_after_days" integer DEFAULT 14 NOT NULL,
	"show_on_site" boolean DEFAULT false NOT NULL,
	"active" boolean DEFAULT true NOT NULL,
	"checked_at" timestamp with time zone,
	"last_error" varchar(300),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" varchar(20) NOT NULL,
	"unit_id" uuid,
	"listing_id" uuid,
	"project_id" uuid,
	"before" varchar(60),
	"after" varchar(60),
	"source" varchar(200) NOT NULL,
	"at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "units" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"source_id" uuid NOT NULL,
	"code" varchar(40) NOT NULL,
	"key" varchar(220) NOT NULL,
	"building" varchar(160),
	"type" varchar(40),
	"bedrooms" integer,
	"size_sqft" integer,
	"price" numeric(14, 2),
	"floor" varchar(20),
	"view" varchar(120),
	"state" varchar(20) DEFAULT 'available' NOT NULL,
	"confirmed_at" timestamp with time zone NOT NULL,
	"listing_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "listings" ADD COLUMN "checked_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_source_id_inventory_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."inventory_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_batches" ADD CONSTRAINT "inventory_batches_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_changes" ADD CONSTRAINT "inventory_changes_batch_id_inventory_batches_id_fk" FOREIGN KEY ("batch_id") REFERENCES "public"."inventory_batches"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_changes" ADD CONSTRAINT "inventory_changes_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_sources" ADD CONSTRAINT "inventory_sources_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_sources" ADD CONSTRAINT "inventory_sources_project_id_content_entries_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."content_entries"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "inventory_sources" ADD CONSTRAINT "inventory_sources_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_events" ADD CONSTRAINT "market_events_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_events" ADD CONSTRAINT "market_events_unit_id_units_id_fk" FOREIGN KEY ("unit_id") REFERENCES "public"."units"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_events" ADD CONSTRAINT "market_events_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_events" ADD CONSTRAINT "market_events_project_id_content_entries_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."content_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_source_id_inventory_sources_id_fk" FOREIGN KEY ("source_id") REFERENCES "public"."inventory_sources"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "units" ADD CONSTRAINT "units_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "inventory_batches_tenant" ON "inventory_batches" USING btree ("tenant_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_batches_source" ON "inventory_batches" USING btree ("source_id","created_at");--> statement-breakpoint
CREATE INDEX "inventory_changes_batch" ON "inventory_changes" USING btree ("batch_id");--> statement-breakpoint
CREATE INDEX "inventory_sources_tenant" ON "inventory_sources" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "inventory_sources_project" ON "inventory_sources" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "market_events_tenant" ON "market_events" USING btree ("tenant_id","at");--> statement-breakpoint
CREATE INDEX "market_events_unit" ON "market_events" USING btree ("unit_id","at");--> statement-breakpoint
CREATE UNIQUE INDEX "units_source_key" ON "units" USING btree ("source_id","key");--> statement-breakpoint
CREATE INDEX "units_tenant_state" ON "units" USING btree ("tenant_id","state");--> statement-breakpoint
CREATE INDEX "units_listing" ON "units" USING btree ("listing_id");