ALTER TABLE "leads" ADD COLUMN "follow_up_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "leads" ADD COLUMN "follow_up_note" varchar(300);--> statement-breakpoint
CREATE INDEX "leads_tenant_follow_up" ON "leads" USING btree ("tenant_id","follow_up_at") WHERE follow_up_at is not null;