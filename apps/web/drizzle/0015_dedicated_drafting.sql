-- Stop safely if an installation has custom automation types we cannot migrate.
DO $$ BEGIN
  IF EXISTS (
    SELECT 1 FROM automations
    WHERE "trigger" <> 'message.received' OR action <> 'draft-reply'
       OR channel NOT IN ('resend', 'all')
  ) THEN
    RAISE EXCEPTION 'Unsupported automation settings';
  END IF;
END $$;
--> statement-breakpoint
DROP TRIGGER default_automations ON teams;
DROP FUNCTION seed_team_automations();

ALTER TABLE automation_runs RENAME TO draft_runs;
ALTER TABLE automations RENAME TO draft_settings;
ALTER TABLE draft_runs RENAME COLUMN rule TO settings_id;
ALTER INDEX automation_runs_tenant_id_team_id_started_index
  RENAME TO draft_runs_tenant_id_team_id_started_index;
--> statement-breakpoint
ALTER TABLE draft_settings
  RENAME CONSTRAINT automations_tenant_id_tenants_id_fk TO draft_settings_tenant_id_tenants_id_fk;
ALTER TABLE draft_settings
  RENAME CONSTRAINT automations_tenant_id_team_id_teams_tenant_id_id_fk
  TO draft_settings_tenant_id_team_id_teams_tenant_id_id_fk;
ALTER TABLE draft_runs
  RENAME CONSTRAINT automation_runs_tenant_id_tenants_id_fk TO draft_runs_tenant_id_tenants_id_fk;
ALTER TABLE draft_runs
  RENAME CONSTRAINT automation_runs_tenant_id_team_id_teams_tenant_id_id_fk
  TO draft_runs_tenant_id_team_id_teams_tenant_id_id_fk;

ALTER TABLE draft_settings
  DROP CONSTRAINT automations_tenant_id_team_id_trigger_action_unique,
  DROP COLUMN "trigger", DROP COLUMN action, DROP COLUMN channel,
  ADD CONSTRAINT draft_settings_tenant_id_team_id_unique UNIQUE (tenant_id, team_id);
ALTER TABLE draft_runs
  DROP CONSTRAINT automation_runs_tenant_id_rule_source_unique,
  ADD CONSTRAINT draft_runs_tenant_id_team_id_source_unique UNIQUE (tenant_id, team_id, source);
--> statement-breakpoint
CREATE FUNCTION seed_draft_settings() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  INSERT INTO public.draft_settings (tenant_id, team_id) VALUES (NEW.tenant_id, NEW.id);
  RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER default_draft_settings AFTER INSERT ON teams
  FOR EACH ROW EXECUTE FUNCTION seed_draft_settings();
--> statement-breakpoint
-- Main migrates while Vercel still serves the previous inbox. Keep its reads
-- and run writes on the same tenant-scoped rows until outstanding work drains.
DO $$ BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    CREATE VIEW public.automations WITH (security_invoker = true) AS
      SELECT tenant_id, team_id, id, 'message.received'::text AS "trigger",
        'draft-reply'::text AS action, enabled, 'resend'::text AS channel,
        instructions, connector_ids, zone, version
      FROM public.draft_settings;
    CREATE VIEW public.automation_runs WITH (security_invoker = true) AS
      SELECT tenant_id, team_id, id, settings_id AS rule, version, source,
        thread, status, started, finished
      FROM public.draft_runs;
    GRANT SELECT ON public.automations TO letterdesk_runtime;
    GRANT SELECT, INSERT, UPDATE ON public.automation_runs TO letterdesk_runtime;
  END IF;
END $$;
