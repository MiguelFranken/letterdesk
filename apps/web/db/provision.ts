import { randomUUID } from "node:crypto";

import { hashPassword } from "better-auth/crypto";
import { Client } from "pg";
import { z } from "zod";

import { seal } from "@/lib/workspace/vault";

import { configSchema, legacyTenant } from "../lib/channels/resend";

async function provision() {
  const legacy = process.argv.includes("--legacy");
  const tenant = legacy ? legacyTenant : randomUUID();
  const email = z.email().toLowerCase().parse(process.env.OWNER_EMAIL);
  const password = await hashPassword(
    z.string().min(12).max(128).parse(process.env.OWNER_PASSWORD),
  );

  const name = z.string().trim().min(1).max(100).parse(process.env.OWNER_NAME);
  const workspace = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .parse(process.env.WORKSPACE_NAME);

  const user = randomUUID();
  const client = new Client({ connectionString: process.env.DATABASE_URL });
  await client.connect();
  try {
    await client.query("begin");
    if (legacy) {
      await client.query("select id from tenants where id=$1 for update", [
        tenant,
      ]);

      if (
        (
          await client.query("select 1 from membership where tenant_id=$1", [
            tenant,
          ])
        ).rowCount
      ) {
        throw Error("Already claimed");
      }

      await client.query("update tenants set name=$2 where id=$1", [
        tenant,
        workspace,
      ]);

      const config = configSchema.parse({
        address: process.env.INBOX_ADDRESS,
        apiKey: process.env.RESEND_API_KEY,
        mode: process.env.LETTERDESK_BRIDGE_SECRET
          ? "bridge"
          : process.env.RESEND_WEBHOOK_SECRET
            ? "webhook"
            : "manual",
        secret:
          process.env.LETTERDESK_BRIDGE_SECRET ||
          process.env.RESEND_WEBHOOK_SECRET ||
          "",
      });

      await client.query(
        "insert into channels(tenant_id,kind,config,enabled) values($1,'resend',$2,true)",
        [tenant, seal(tenant, "resend", config)],
      );
    } else {
      await client.query("insert into tenants(id,name) values($1,$2)", [
        tenant,
        workspace,
      ]);
    }

    await client.query(
      "insert into auth_user(id,email,name) values($1,$2,$3)",
      [user, email, name],
    );

    await client.query(
      "insert into auth_account(id,user_id,account_id,provider_id,password) values($1,$2,$2,'credential',$3)",
      [randomUUID(), user, password],
    );

    await client.query(
      "insert into teams(tenant_id,id,name) values($1,$1,$2)",
      [tenant, workspace],
    );

    await client.query(
      "insert into membership(user_id,tenant_id,team_id,owner) values($1,$2,$2,true)",
      [user, tenant],
    );

    await client.query("commit");
    console.log("Workspace provisioned", tenant);
  } finally {
    await client.end();
  }
}

provision().catch(() => {
  console.error(
    "Provisioning failed. Check credentials, workspace and unique email.",
  );

  process.exitCode = 1;
});
