import { and, eq } from "drizzle-orm";

import { resource } from "@/lib/api/access";
import { scoped, db } from "@/lib/db";
import type { requireIdentity } from "@/lib/workspace/session";
import {
  apiKeys,
  oauthConsent,
  oauthClient,
} from "@letterdesk/database/schema";

export async function developerAccess(
  who: Awaited<ReturnType<typeof requireIdentity>>,
) {
  const [keys, apps] = await Promise.all([
    who.owner
      ? scoped(who.tenant, (tx) =>
          tx
            .select({
              id: apiKeys.id,
              name: apiKeys.name,
              scopes: apiKeys.scopes,
              expires: apiKeys.expires,
              lastUsed: apiKeys.lastUsed,
            })
            .from(apiKeys),
        )
      : [],
    db()
      .select({
        name: oauthClient.name,
        id: oauthConsent.clientId,
        scopes: oauthConsent.scopes,
      })
      .from(oauthConsent)
      .innerJoin(oauthClient, eq(oauthConsent.clientId, oauthClient.clientId))
      .where(
        and(
          eq(oauthConsent.userId, who.userId),
          eq(oauthConsent.referenceId, who.tenant + ":" + who.team),
        ),
      ),
  ]);

  return {
    checkedAt: Date.now(),
    keys,
    apps,
    owner: who.owner,
    url: resource(),
  };
}
