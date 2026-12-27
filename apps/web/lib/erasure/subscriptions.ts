import { eq } from "drizzle-orm";

import { instagram, unsubscribe } from "@/lib/channels/instagram";
import type { Transaction } from "@/lib/db";
import { credentials } from "@/lib/mcp/credentials";
import { mcpConnectors } from "@letterdesk/database/schema";

// The request is already fenced. Only remove grants belonging to this
// installation. An inaccessible provider must leave the request retryable.
export async function revokeWorkspaceSubscriptions(
  tenant: string,
  tx: Transaction,
) {
  const account = await instagram.readChannel(tenant, tx);
  if (account?.config.accessToken) {
    await unsubscribe(account.config);
  }

  const connectors = await tx
    .select()
    .from(mcpConnectors)
    .where(eq(mcpConnectors.tenantId, tenant));

  for (const connector of connectors) {
    if (connector.provider === "connect") {
      const revoked = await credentials(
        connector,
        connector.author ?? connector.id,
      ).revoke();

      if (!revoked) {
        throw Error("Connector revocation failed");
      }
    }
  }
}
