CREATE TABLE "instagram_routes" (
	"account_id" text PRIMARY KEY NOT NULL,
	"tenant_id" uuid NOT NULL,
	CONSTRAINT "instagram_routes_tenant_id_unique" UNIQUE("tenant_id")
);
--> statement-breakpoint
ALTER TABLE "instagram_routes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_routes" ADD CONSTRAINT "instagram_routes_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "instagram_routes" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);--> statement-breakpoint
CREATE POLICY "instagram_destination" ON "instagram_routes" AS PERMISSIVE FOR SELECT TO public USING ("instagram_routes"."account_id" = current_setting('app.instagram_account',true));
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='letterdesk_runtime') THEN
 GRANT SELECT, INSERT, DELETE ON instagram_routes TO letterdesk_runtime;
 END IF;
END $$;
