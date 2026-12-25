CREATE TABLE "inbox_versions" (
	"tenant_id" uuid NOT NULL,
	"scope" text NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"pending" boolean DEFAULT true NOT NULL,
	CONSTRAINT "inbox_versions_tenant_id_scope_pk" PRIMARY KEY("tenant_id","scope")
);
--> statement-breakpoint
ALTER TABLE "inbox_versions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "inbox_versions" ADD CONSTRAINT "inbox_versions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "pending_inbox" ON "inbox_versions" USING btree ("tenant_id") WHERE pending;--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "inbox_versions" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
-- All writers (including workflows and external API calls) advance the same
-- durable version. Keep team drafts separate from tenant-wide mail.
CREATE FUNCTION mark_inbox_change() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE
  item record;
  audience text := 'workspace';
BEGIN
  IF TG_OP = 'DELETE' THEN
    item := OLD;
  ELSE
    item := NEW;
  END IF;

  IF TG_TABLE_NAME = 'reply_drafts' THEN
    audience := item.team_id::text;
  END IF;

  INSERT INTO public.inbox_versions (tenant_id, scope)
  VALUES (item.tenant_id, audience)
  ON CONFLICT (tenant_id, scope) DO UPDATE
    SET version = excluded.version, pending = true;

  IF TG_TABLE_NAME IN ('workspace_messages', 'workspace_notes') THEN
    INSERT INTO public.inbox_versions (tenant_id, scope, pending)
    VALUES (item.tenant_id, 'history:' || item.thread, false)
    ON CONFLICT (tenant_id, scope) DO UPDATE SET version = excluded.version;
  END IF;

  PERFORM set_config('app.inbox_changed', 'yes', true);
  RETURN NULL;
END $$;
--> statement-breakpoint
DO $$
DECLARE
  source text;
BEGIN
  FOREACH source IN ARRAY ARRAY[
    'workspace_messages', 'workspace_notes', 'workspace_settlements',
    'reply_drafts', 'decision_policies', 'thread_decisions',
    'channels', 'mcp_connectors'
  ] LOOP
    EXECUTE format(
      'CREATE TRIGGER inbox_change AFTER INSERT OR UPDATE OR DELETE ON %I
       FOR EACH ROW EXECUTE FUNCTION mark_inbox_change()', source
    );
  END LOOP;

  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    GRANT SELECT, INSERT, UPDATE ON inbox_versions TO letterdesk_runtime;
  END IF;
END $$;
