ALTER TABLE "messages" RENAME TO "workspace_messages";--> statement-breakpoint
ALTER TABLE "conversation_notes" RENAME TO "workspace_notes";--> statement-breakpoint
ALTER TABLE "thread_settlements" RENAME TO "workspace_settlements";--> statement-breakpoint
ALTER TABLE "workspace_messages" DROP CONSTRAINT "messages_status_check";--> statement-breakpoint
ALTER TABLE "workspace_messages" DROP CONSTRAINT "messages_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_notes" DROP CONSTRAINT "conversation_notes_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_settlements" DROP CONSTRAINT "thread_settlements_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "workspace_settlements" DROP CONSTRAINT "thread_settlements_tenant_id_thread_pk";--> statement-breakpoint
ALTER TABLE "workspace_settlements" ADD CONSTRAINT "workspace_settlements_tenant_id_thread_pk" PRIMARY KEY("tenant_id","thread");--> statement-breakpoint
ALTER TABLE "workspace_messages" ADD CONSTRAINT "workspace_messages_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_notes" ADD CONSTRAINT "workspace_notes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_settlements" ADD CONSTRAINT "workspace_settlements_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "workspace_messages" ADD CONSTRAINT "messages_status_check" CHECK ("workspace_messages"."status" in ('received','pending','sent','failed'));
--> statement-breakpoint
-- Temporary compatibility for a rolling upgrade from the original single inbox.
-- No legacy views are installed on fresh databases or multi-tenant deployments.
DO $$
BEGIN
 IF current_setting('letterdesk.rolling',true)='on' AND (SELECT count(*) FROM tenants)=1 THEN
   CREATE UNIQUE INDEX rolling_provider ON workspace_messages(provider_id);
   CREATE UNIQUE INDEX rolling_thread ON workspace_settlements(thread);
   CREATE VIEW messages AS SELECT * FROM workspace_messages WHERE tenant_id='00000000-0000-4000-8000-000000000001' WITH LOCAL CHECK OPTION;
   CREATE VIEW conversation_notes AS SELECT * FROM workspace_notes WHERE tenant_id='00000000-0000-4000-8000-000000000001' WITH LOCAL CHECK OPTION;
   CREATE VIEW thread_settlements AS SELECT * FROM workspace_settlements WHERE tenant_id='00000000-0000-4000-8000-000000000001' WITH LOCAL CHECK OPTION;
   ALTER VIEW messages ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-4000-8000-000000000001';
   ALTER VIEW conversation_notes ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-4000-8000-000000000001';
   ALTER VIEW thread_settlements ALTER COLUMN tenant_id SET DEFAULT '00000000-0000-4000-8000-000000000001';
 END IF;
END $$;
