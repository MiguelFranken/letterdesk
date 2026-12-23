CREATE INDEX "draft_replay" ON "draft_runs" USING btree ("tenant_id","source","status");--> statement-breakpoint
CREATE INDEX "inbox_activity" ON "workspace_messages" USING btree ("tenant_id","created_at","id");--> statement-breakpoint
CREATE INDEX "inbox_note_ids" ON "workspace_notes" USING btree ("tenant_id","id");