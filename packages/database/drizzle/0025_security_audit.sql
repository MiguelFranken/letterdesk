CREATE TABLE "security_audit_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"occurred_at" timestamp with time zone DEFAULT clock_timestamp() NOT NULL,
	"workspace_ref" uuid NOT NULL,
	"actor_kind" text NOT NULL,
	"actor_ref" text NOT NULL,
	"action" text NOT NULL,
	"target_kind" text NOT NULL,
	"target_ref" text NOT NULL,
	"outcome" text NOT NULL,
	"correlation_id" uuid NOT NULL,
	"event_key" uuid NOT NULL,
	"schema_version" integer DEFAULT 1 NOT NULL,
	"affected_count" integer,
	"reason" text,
	CONSTRAINT "security_audit_events_workspace_ref_event_key_unique" UNIQUE("workspace_ref","event_key"),
	CONSTRAINT "security_version" CHECK (schema_version = 1),
	CONSTRAINT "security_refs" CHECK (actor_ref ~ '^[0-9a-f]{64}$' AND target_ref ~ '^[0-9a-f]{64}$')
);
--> statement-breakpoint
ALTER TABLE "security_audit_events" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "security_history_cursor" ON "security_audit_events" USING btree ("workspace_ref","occurred_at" DESC NULLS LAST,"id" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "security_correlation" ON "security_audit_events" USING btree ("workspace_ref","correlation_id");--> statement-breakpoint
CREATE POLICY "audit_boundary" ON "security_audit_events" AS PERMISSIVE FOR ALL TO public USING (workspace_ref = nullif(current_setting('app.tenant_id', true),'')::uuid);