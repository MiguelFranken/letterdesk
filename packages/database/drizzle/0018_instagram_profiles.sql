CREATE TABLE "instagram_profiles" (
	"tenant_id" uuid NOT NULL,
	"account_id" text NOT NULL,
	"sender" text NOT NULL,
	"username" text NOT NULL,
	"picture" text,
	"refreshed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "instagram_profiles_tenant_id_account_id_sender_pk" PRIMARY KEY("tenant_id","account_id","sender")
);
--> statement-breakpoint
ALTER TABLE "instagram_profiles" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "instagram_profiles" ADD CONSTRAINT "instagram_profiles_tenant_id_tenants_id_fk" FOREIGN KEY ("tenant_id") REFERENCES "public"."tenants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE POLICY "tenant_boundary" ON "instagram_profiles" AS PERMISSIVE FOR ALL TO public USING (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid) WITH CHECK (tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid);
--> statement-breakpoint
DO $$ BEGIN
 IF EXISTS (SELECT FROM pg_roles WHERE rolname='letterdesk_runtime') THEN
 GRANT SELECT, INSERT, UPDATE, DELETE ON instagram_profiles TO letterdesk_runtime;
 END IF;
END $$;
