CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE INDEX "listings_public_newest" ON "listings" USING btree ("tenant_id","purpose","approved_at") WHERE status = 'published';--> statement-breakpoint
CREATE INDEX "listings_public_price" ON "listings" USING btree ("tenant_id","purpose","price") WHERE status = 'published';--> statement-breakpoint
CREATE INDEX "listings_public_area" ON "listings" USING btree ("tenant_id","area_id") WHERE status = 'published';--> statement-breakpoint
CREATE INDEX "listings_public_text" ON "listings" USING gin ((lower(coalesce(title, '') || ' ' || coalesce(community, '') || ' ' || coalesce(building, ''))) gin_trgm_ops) WHERE status = 'published';