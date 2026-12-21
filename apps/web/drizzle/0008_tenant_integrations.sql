CREATE TABLE "integration_audit" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"server" uuid NOT NULL,
	"actor" text NOT NULL,
	"event" text NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "integration_audit" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "agent_servers" DROP CONSTRAINT "agent_servers_tenant_id_team_id_name_unique";--> statement-breakpoint
ALTER TABLE "agent_servers" DROP CONSTRAINT "agent_servers_tenant_id_team_id_teams_tenant_id_id_fk";
--> statement-breakpoint
ALTER TABLE "agent_servers" ALTER COLUMN "team_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "environment" text DEFAULT 'legacy' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "provider" text DEFAULT 'direct' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "auth_type" text DEFAULT 'oauth2' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "connector" text;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "author" text;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "status" text DEFAULT 'disabled' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "scopes" text[] DEFAULT '{}' NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "tools" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "created" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "agent_servers" ADD COLUMN "updated" timestamp with time zone DEFAULT now() NOT NULL;--> statement-breakpoint
ALTER TABLE "integration_audit" ADD CONSTRAINT "integration_audit_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tenant_servers" ON "agent_servers" USING btree ("tenant_id","environment");--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "integration_audit" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = $q$letterdesk_runtime$q$) THEN
 GRANT INSERT ON integration_audit TO letterdesk_runtime;
 END IF;
END $$;
