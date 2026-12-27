import { ORPCError } from "@orpc/server";
import { and, eq, gt, sql } from "drizzle-orm";

import { apiOrigin, unconfiguredPreview } from "@/lib/api/origin";
import type { Transaction } from "@/lib/db";
import { db, scoped } from "@/lib/db";
import { membershipFor, tokenHash } from "@/lib/workspace/session";
import { agentScopes } from "@letterdesk/api-contract";
import type { Scope } from "@letterdesk/api-contract";
import {
  apiEvents,
  apiKeys,
  oauthAccessToken,
  oauthConsent,
  oauthRefreshToken,
} from "@letterdesk/database/schema";

export type Actor = {
  tenant: string;
  team: string;
  actor: string;
  scopes: ReadonlyArray<string>;
};

const credentials = new WeakMap<Actor, string>();

function authenticated(actor: Actor, hash: string) {
  credentials.set(actor, hash);

  return actor;
}

export function resource() {
  return new URL("/api/mcp", apiOrigin()).href;
}

export async function authenticate(
  req: Request,
  mcp = false,
): Promise<Actor | null> {
  const token = req.headers
    .get("authorization")
    ?.match(/^Bearer (\S{1,2048})$/i)?.[1];

  if (unconfiguredPreview() || !token) {
    return null;
  }

  const hash = tokenHash(token);
  if (mcp) {
    const [grant] = await db()
      .select()
      .from(oauthAccessToken)
      .where(
        and(
          eq(oauthAccessToken.token, hash),
          gt(oauthAccessToken.expiresAt, new Date()),
        ),
      );

    if (
      !grant?.userId ||
      grant.revoked ||
      !grant.resources?.includes(resource())
    ) {
      return null;
    }

    const member = await membershipFor(grant.userId);
    if (!member || grant.referenceId !== member.tenant + ":" + member.team) {
      return null;
    }

    const [consent] = await db()
      .select({ scopes: oauthConsent.scopes })
      .from(oauthConsent)
      .where(
        and(
          eq(oauthConsent.userId, grant.userId),
          eq(oauthConsent.clientId, grant.clientId),
          eq(oauthConsent.referenceId, grant.referenceId),
        ),
      );

    if (!consent) {
      return null;
    }

    return authenticated(
      {
        ...member,
        actor: "mcp:" + grant.userId + ":" + grant.clientId,
        scopes: agentScopes.filter(
          (s) => grant.scopes.includes(s) && consent.scopes.includes(s),
        ),
      },
      hash,
    );
  }

  const [key] = await db().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.key_hash',${hash},true)`);

    return tx
      .select()
      .from(apiKeys)
      .where(and(eq(apiKeys.hash, hash), gt(apiKeys.expires, new Date())));
  });

  if (!key) {
    return null;
  }

  const member = await membershipFor(key.userId);
  if (
    !member?.owner ||
    member.tenant !== key.tenantId ||
    member.team !== key.teamId
  ) {
    return null;
  }

  // The key list displays a UTC date. Avoid a write transaction per request.
  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  if (!key.lastUsed || key.lastUsed < today) {
    await scoped(member.tenant, (tx) =>
      tx
        .update(apiKeys)
        .set({ lastUsed: sql`now()` })
        .where(
          and(
            eq(apiKeys.id, key.id),
            sql`(${apiKeys.lastUsed} is null or ${apiKeys.lastUsed} < ${today.toISOString()}::timestamptz)`,
          ),
        ),
    );
  }

  return authenticated(
    { ...member, actor: "key:" + key.id, scopes: key.scopes },
    hash,
  );
}

export async function authorize(who: Actor, scope: Scope, operation: string) {
  if (!who.scopes.includes(scope)) {
    const hash = credentials.get(who);
    if (hash) {
      const source = who.actor.startsWith("key:") ? "api" : "mcp";
      await scoped(who.tenant, (tx) =>
        tx.execute(
          sql`select public.deny_scope(${hash}, gen_random_uuid(), ${source})`,
        ),
      );
    }

    throw new ORPCError("FORBIDDEN");
  }

  await scoped(who.tenant, async (tx) => {
    await tx.execute(
      sql`select pg_advisory_xact_lock(hashtextextended(${who.actor},1))`,
    );

    const [row] = await tx
      .select({ count: sql<number>`count(*)::int` })
      .from(apiEvents)
      .where(
        and(
          eq(apiEvents.actor, who.actor),
          sql`at > now()-interval '1 minute'`,
        ),
      );

    if (row.count >= 120) {
      throw new ORPCError("TOO_MANY_REQUESTS");
    }

    await tx
      .insert(apiEvents)
      .values({ tenantId: who.tenant, actor: who.actor, operation });
  });
}

export async function disconnect(
  userId: string,
  clientId: string,
  tenant?: string,
) {
  async function revoke(tx: Transaction) {
    for (const t of [oauthAccessToken, oauthRefreshToken, oauthConsent]) {
      await tx
        .delete(t)
        .where(and(eq(t.userId, userId), eq(t.clientId, clientId)));
    }
  }

  return tenant ? scoped(tenant, revoke) : db().transaction(revoke);
}
