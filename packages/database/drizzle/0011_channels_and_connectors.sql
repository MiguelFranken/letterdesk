ALTER TABLE "connectors" RENAME TO "channels";
--> statement-breakpoint
ALTER TABLE "channels" RENAME CONSTRAINT "connectors_tenant_id_tenants_id_fk" TO "channels_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "channels" RENAME CONSTRAINT "connectors_tenant_id_kind_pk" TO "channels_tenant_id_kind_pk";
--> statement-breakpoint
ALTER TABLE "agent_servers" RENAME TO "mcp_connectors";
--> statement-breakpoint
ALTER TABLE "mcp_connectors" RENAME CONSTRAINT "agent_servers_tenant_id_tenants_id_fk" TO "mcp_connectors_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "mcp_connectors" RENAME CONSTRAINT "agent_servers_pkey" TO "mcp_connectors_pkey";
--> statement-breakpoint
ALTER TABLE "integration_audit" RENAME TO "connector_audit";
--> statement-breakpoint
ALTER TABLE "connector_audit" RENAME CONSTRAINT "integration_audit_tenant_id_tenants_id_fk" TO "connector_audit_tenant_id_tenants_id_fk";
--> statement-breakpoint
ALTER TABLE "connector_audit" RENAME CONSTRAINT "integration_audit_pkey" TO "connector_audit_pkey";
--> statement-breakpoint
ALTER INDEX "tenant_servers" RENAME TO "tenant_connectors";
--> statement-breakpoint
ALTER TABLE "mcp_connectors" RENAME COLUMN "connector" TO "provider_uid";
--> statement-breakpoint
ALTER TABLE "connector_audit" RENAME COLUMN "server" TO "connector_id";
--> statement-breakpoint
ALTER TABLE "automations" RENAME COLUMN "connector" TO "channel";
--> statement-breakpoint
ALTER TABLE "automations" RENAME COLUMN "servers" TO "connector_ids";
