ALTER TABLE "draft_runs" ADD COLUMN "target" uuid;
--> statement-breakpoint
-- Draft activity is private to the team. Advance the same durable revision
-- as saved drafts, including on failure when no reply_drafts row is created.
CREATE FUNCTION mark_draft_progress() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.inbox_versions (tenant_id, scope)
  VALUES (NEW.tenant_id, NEW.team_id::text)
  ON CONFLICT (tenant_id, scope) DO UPDATE
    SET version = excluded.version, pending = true;

  PERFORM set_config('app.inbox_changed', 'yes', true);
  RETURN NULL;
END $$;
--> statement-breakpoint
CREATE TRIGGER draft_progress AFTER INSERT OR UPDATE OF status ON draft_runs
  FOR EACH ROW EXECUTE FUNCTION mark_draft_progress();
--> statement-breakpoint
CREATE TRIGGER draft_configuration AFTER UPDATE OF version ON draft_settings
  FOR EACH ROW EXECUTE FUNCTION mark_draft_progress();
