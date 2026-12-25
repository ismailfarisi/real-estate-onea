CREATE TABLE "investor_reports" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"investor_id" uuid NOT NULL,
	"kind" varchar(20) NOT NULL,
	"state" varchar(20) DEFAULT 'waiting' NOT NULL,
	"title" varchar(200) NOT NULL,
	"text" text NOT NULL,
	"items" jsonb NOT NULL,
	"language" varchar(5) DEFAULT 'en' NOT NULL,
	"written_by" varchar(120) NOT NULL,
	"created_by_id" uuid,
	"decided_by_id" uuid,
	"decided_at" timestamp with time zone,
	"sent_by" varchar(20),
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "investors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"lead_id" uuid NOT NULL,
	"budget_min" numeric(14, 2),
	"budget_max" numeric(14, 2),
	"target_yield" numeric(4, 1),
	"areas" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"types" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"min_beds" integer,
	"max_beds" integer,
	"stage" varchar(20) DEFAULT 'any' NOT NULL,
	"hold_years" integer,
	"language" varchar(5) DEFAULT 'en' NOT NULL,
	"note" varchar(1000),
	"active" boolean DEFAULT true NOT NULL,
	"alerts_ok_at" timestamp with time zone,
	"alerts_ok_by_id" uuid,
	"origin" varchar(20) DEFAULT 'staff' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "market_figures" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"kind" varchar(20) NOT NULL,
	"area_id" uuid,
	"project_id" uuid,
	"building" varchar(160),
	"property_type" varchar(40),
	"bedrooms" integer,
	"value" numeric(14, 2) NOT NULL,
	"source" varchar(160) NOT NULL,
	"as_of" varchar(10) NOT NULL,
	"added_by_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "market_events" ADD COLUMN "scanned_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "investor_reports" ADD CONSTRAINT "investor_reports_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investor_reports" ADD CONSTRAINT "investor_reports_investor_id_investors_id_fk" FOREIGN KEY ("investor_id") REFERENCES "public"."investors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investor_reports" ADD CONSTRAINT "investor_reports_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investor_reports" ADD CONSTRAINT "investor_reports_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investors" ADD CONSTRAINT "investors_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investors" ADD CONSTRAINT "investors_lead_id_leads_id_fk" FOREIGN KEY ("lead_id") REFERENCES "public"."leads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "investors" ADD CONSTRAINT "investors_alerts_ok_by_id_users_id_fk" FOREIGN KEY ("alerts_ok_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_figures" ADD CONSTRAINT "market_figures_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_figures" ADD CONSTRAINT "market_figures_area_id_areas_id_fk" FOREIGN KEY ("area_id") REFERENCES "public"."areas"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_figures" ADD CONSTRAINT "market_figures_project_id_content_entries_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."content_entries"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "market_figures" ADD CONSTRAINT "market_figures_added_by_id_users_id_fk" FOREIGN KEY ("added_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "investor_reports_investor" ON "investor_reports" USING btree ("investor_id","created_at");--> statement-breakpoint
CREATE INDEX "investor_reports_waiting" ON "investor_reports" USING btree ("tenant_id") WHERE state = 'waiting';--> statement-breakpoint
CREATE UNIQUE INDEX "investors_lead" ON "investors" USING btree ("lead_id");--> statement-breakpoint
CREATE INDEX "investors_tenant" ON "investors" USING btree ("tenant_id");--> statement-breakpoint
CREATE INDEX "market_figures_tenant" ON "market_figures" USING btree ("tenant_id","kind");--> statement-breakpoint
CREATE INDEX "market_events_new" ON "market_events" USING btree ("tenant_id","at") WHERE scanned_at is null;