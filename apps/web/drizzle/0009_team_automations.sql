CREATE TABLE "automations" (
	"tenant_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"trigger" text DEFAULT 'message.received' NOT NULL,
	"action" text DEFAULT 'draft-reply' NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"connector" text DEFAULT 'resend' NOT NULL,
	"instructions" text DEFAULT '' NOT NULL,
	"servers" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"zone" text DEFAULT 'UTC' NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "automations_tenant_id_team_id_trigger_action_unique" UNIQUE("tenant_id","team_id","trigger","action")
);
--> statement-breakpoint
ALTER TABLE "automations" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "reply_drafts" (
	"tenant_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source" uuid NOT NULL,
	"thread" uuid NOT NULL,
	"body" text NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	CONSTRAINT "reply_drafts_tenant_id_team_id_thread_unique" UNIQUE("tenant_id","team_id","thread")
);
--> statement-breakpoint
ALTER TABLE "reply_drafts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "automation_runs" (
	"tenant_id" uuid NOT NULL,
	"team_id" uuid NOT NULL,
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"rule" uuid NOT NULL,
	"version" uuid NOT NULL,
	"source" uuid NOT NULL,
	"thread" uuid NOT NULL,
	"status" text DEFAULT 'queued' NOT NULL,
	"started" timestamp with time zone DEFAULT now() NOT NULL,
	"finished" timestamp with time zone,
	CONSTRAINT "automation_runs_tenant_id_rule_source_unique" UNIQUE("tenant_id","rule","source")
);
--> statement-breakpoint
ALTER TABLE "automation_runs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automations" ADD CONSTRAINT "automations_tenant_id_team_id_teams_tenant_id_id_fk" FOREIGN KEY ("tenant_id","team_id") REFERENCES "public"."teams"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_drafts" ADD CONSTRAINT "reply_drafts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "reply_drafts" ADD CONSTRAINT "reply_drafts_tenant_id_team_id_teams_tenant_id_id_fk" FOREIGN KEY ("tenant_id","team_id") REFERENCES "public"."teams"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "automation_runs" ADD CONSTRAINT "automation_runs_tenant_id_team_id_teams_tenant_id_id_fk" FOREIGN KEY ("tenant_id","team_id") REFERENCES "public"."teams"("tenant_id","id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "automation_runs_tenant_id_team_id_started_index" ON "automation_runs" USING btree ("tenant_id","team_id","started");--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "automations" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "reply_drafts" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "automation_runs" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
INSERT INTO automations (tenant_id,team_id) SELECT tenant_id,id FROM teams;
--> statement-breakpoint
CREATE FUNCTION seed_team_automations() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 INSERT INTO public.automations (tenant_id,team_id) VALUES (NEW.tenant_id, NEW.id);
 RETURN NEW;
END $$;
--> statement-breakpoint
CREATE TRIGGER default_automations AFTER INSERT ON teams FOR EACH ROW EXECUTE FUNCTION seed_team_automations();
