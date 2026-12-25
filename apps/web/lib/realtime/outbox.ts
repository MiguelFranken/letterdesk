import { and, eq } from "drizzle-orm";

import { inboxVersions } from "@letterdesk/database/schema";

import { transaction } from "../database";
import { publisher, streamKey, topic } from "./redis";

export async function publishPending(tenant: string) {
  const events = await transaction(tenant, (tx) =>
    tx.select().from(inboxVersions).where(eq(inboxVersions.pending, true)),
  );

  for (const { scope, version } of events) {
    await publisher().xadd(
      streamKey(),
      "MAXLEN",
      "~",
      4096,
      "*",
      "topic",
      topic(tenant, scope),
    );

    // A concurrent write may already have replaced this version. Never
    // acknowledge its notification on behalf of the earlier publisher.
    await transaction(tenant, (tx) =>
      tx
        .update(inboxVersions)
        .set({ pending: false })
        .where(
          and(
            eq(inboxVersions.scope, scope),
            eq(inboxVersions.version, version),
          ),
        ),
    );
  }
}
