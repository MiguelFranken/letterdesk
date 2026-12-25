ALTER TABLE "draft_runs" ADD COLUMN "session" jsonb;--> statement-breakpoint
CREATE INDEX "draft_thread" ON "draft_runs" USING btree ("tenant_id","thread","team_id","started");