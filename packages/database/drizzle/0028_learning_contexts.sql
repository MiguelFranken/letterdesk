CREATE TABLE "learning_contexts" (
	"tenant_id" uuid NOT NULL,
	"message_id" uuid PRIMARY KEY NOT NULL,
	"context" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learning_contexts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "learning_contexts" ADD CONSTRAINT "learning_contexts_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learning_contexts" ADD CONSTRAINT "learning_contexts_message_id_workspace_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "public"."workspace_messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "learning_contexts" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "same_workspace_message" ON "learning_contexts" AS RESTRICTIVE FOR INSERT TO public WITH CHECK (exists (select from workspace_messages where id = message_id and tenant_id = learning_contexts.tenant_id));
--> statement-breakpoint
ALTER TABLE public.learning_contexts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.learning_contexts FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT FROM pg_roles WHERE rolname = 'letterdesk_runtime') THEN
    GRANT SELECT, INSERT, DELETE ON public.learning_contexts TO letterdesk_runtime;
  END IF;
END $$;
