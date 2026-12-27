import { createHash } from "node:crypto";

import { inArray } from "drizzle-orm";

import { inboxVersions } from "@letterdesk/database/schema";

import type { Transaction } from "../db";

export type Audience = { tenant: string; team: string };

export async function readVersion(tx: Transaction, who: Audience) {
  return (await inboxVersionsFor(tx, who)).revision;
}

export async function inboxVersionsFor(tx: Transaction, who: Audience) {
  const versions = await tx
    .select({ scope: inboxVersions.scope, version: inboxVersions.version })
    .from(inboxVersions)
    .where(inArray(inboxVersions.scope, ["workspace", who.team, "erasure"]))
    .orderBy(inboxVersions.scope);

  const revision = createHash("sha256")
    .update(JSON.stringify([who.tenant, who.team, versions]))
    .digest("hex");

  return {
    revision,
    erasureVersion:
      versions.find((row) => row.scope === "erasure")?.version ?? null,
  };
}
