CREATE TABLE "decision_history" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tenant_id" uuid NOT NULL,
	"thread" uuid NOT NULL,
	"source" uuid,
	"actor" text NOT NULL,
	"detail" jsonb NOT NULL,
	"created" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision_history" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "decision_jobs" (
	"tenant_id" uuid NOT NULL,
	"thread" uuid NOT NULL,
	"source" uuid NOT NULL,
	"policy" uuid,
	"status" text NOT NULL,
	"attempt" uuid,
	"due" timestamp with time zone DEFAULT now() NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "decision_jobs_tenant_id_source_pk" PRIMARY KEY("tenant_id","source")
);
--> statement-breakpoint
ALTER TABLE "decision_jobs" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "decision_policies" (
	"tenant_id" uuid PRIMARY KEY NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"config" jsonb NOT NULL
);
--> statement-breakpoint
ALTER TABLE "decision_policies" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "thread_decisions" (
	"tenant_id" uuid NOT NULL,
	"thread" uuid NOT NULL,
	"version" uuid DEFAULT gen_random_uuid() NOT NULL,
	"data" jsonb NOT NULL,
	CONSTRAINT "thread_decisions_tenant_id_thread_pk" PRIMARY KEY("tenant_id","thread")
);
--> statement-breakpoint
ALTER TABLE "thread_decisions" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "decision_history" ADD CONSTRAINT "decision_history_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_jobs" ADD CONSTRAINT "decision_jobs_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_jobs" ADD CONSTRAINT "decision_jobs_source_workspace_messages_id_fk" FOREIGN KEY ("source") REFERENCES "public"."workspace_messages"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "decision_policies" ADD CONSTRAINT "decision_policies_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "thread_decisions" ADD CONSTRAINT "thread_decisions_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "decision_history_thread" ON "decision_history" USING btree ("tenant_id","thread","created");--> statement-breakpoint
CREATE INDEX "decision_due" ON "decision_jobs" USING btree ("tenant_id","status","due");--> statement-breakpoint
CREATE INDEX "decision_thread" ON "decision_jobs" USING btree ("tenant_id","thread");--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "decision_history" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "decision_jobs" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "decision_policies" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "thread_decisions" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='letterdesk_runtime') THEN
 GRANT SELECT, INSERT, UPDATE ON decision_policies, decision_jobs, thread_decisions TO letterdesk_runtime;
 GRANT SELECT, INSERT ON decision_history TO letterdesk_runtime;
 END IF;
END $$;
