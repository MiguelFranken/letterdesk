"use server";

import { randomBytes } from "node:crypto";

import { eq } from "drizzle-orm";
import { z } from "zod";

import { disconnect } from "@/lib/api/access";
import { scoped } from "@/lib/db";
import { asMember, asOwner } from "@/lib/workspace/audit";
import { requireIdentity, tokenHash } from "@/lib/workspace/session";
import { scopes } from "@letterdesk/api-contract";
import { apiKeys } from "@letterdesk/database/schema";

export async function issue(data: FormData) {
  const who = await requireIdentity();

  return asOwner(who, async () => {
    const key = "ld_" + randomBytes(32).toString("base64url");
    await scoped(who.tenant, (tx) =>
      tx.insert(apiKeys).values({
        userId: who.userId,
        tenantId: who.tenant,
        teamId: who.team,
        name: z.string().trim().min(1).max(80).parse(data.get("name")),
        scopes: z.array(z.enum(scopes)).min(1).parse(data.getAll("scope")),
        expires: new Date(Date.now() + 90 * 86_400_000),
        hash: tokenHash(key),
      }),
    );

    return key;
  });
}

export async function revoke(kind: "key" | "app", id: string) {
  const who = await requireIdentity();
  if (kind === "key") {
    await asOwner(who, () =>
      scoped(who.tenant, (tx) =>
        tx.delete(apiKeys).where(eq(apiKeys.id, z.uuid().parse(id))),
      ),
    );
  } else {
    await asMember(who, () => disconnect(who.userId, id, who.tenant));
  }
}
