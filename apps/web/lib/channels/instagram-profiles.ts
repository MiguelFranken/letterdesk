import { eq, sql } from "drizzle-orm";

import { instagramProfiles } from "@letterdesk/database/schema";

import { scoped } from "../db";
import { instagramAddress, lookupProfiles } from "./instagram";

type Config = Parameters<typeof lookupProfiles>[0];
type Row = { sender: string; recipient: string; status: string };

function pictureUrl(value?: string | null) {
  if (!value || !URL.canParse(value)) {
    return null;
  }

  const url = new URL(value);
  const trusted =
    /(^|\.)(cdninstagram\.com|fbcdn\.net|fbsbx\.com|instagram\.com|facebook\.com)$/;

  if (
    url.protocol !== "https:" ||
    !trusted.test(url.hostname) ||
    url.username ||
    url.password ||
    url.searchParams.has("access_token")
  ) {
    return null;
  }

  return url.href;
}

export async function inboxProfiles(
  tenant: string,
  config: Config | undefined,
  rows: Array<Row>,
) {
  const names: Record<string, string> = {};
  const pictures: Record<string, string> = {};
  if (!config) {
    return { names, pictures };
  }

  const { accountId } = config;
  const own = instagramAddress(accountId);
  names[own] = "@" + config.username;
  const senders = new Set<string>();
  for (const row of rows) {
    if (row.status === "received" && row.recipient === own) {
      senders.add(row.sender);
    }
  }

  if (!senders.size) {
    return { names, pictures };
  }

  const cached = await scoped(tenant, (tx) =>
    tx
      .select()
      .from(instagramProfiles)
      .where(eq(instagramProfiles.accountId, accountId)),
  );

  for (const row of cached) {
    if (!senders.has(row.sender)) {
      continue;
    }

    names[row.sender] = "@" + row.username;
    if (row.picture) {
      pictures[row.sender] = row.picture;
    }

    if (Date.now() - row.refreshedAt.getTime() < 6 * 60 * 60_000) {
      senders.delete(row.sender);
    }
  }

  if (!senders.size) {
    return { names, pictures };
  }

  // Resolve before returning the hydrated inbox. Keep the last known handle
  // when Meta is unavailable, and never hold a transaction during the lookup.
  const profiles = await lookupProfiles(config, [...senders]);
  const values: Array<typeof instagramProfiles.$inferInsert> = [];
  for (const [sender, profile] of profiles) {
    const picture = pictureUrl(profile.profile_pic);
    names[sender] = "@" + profile.username;
    if (picture) {
      pictures[sender] = picture;
    } else {
      delete pictures[sender];
    }

    values.push({
      tenantId: tenant,
      accountId,
      sender,
      username: profile.username,
      picture,
    });
  }

  if (values.length) {
    await scoped(tenant, (tx) =>
      tx
        .insert(instagramProfiles)
        .values(values)
        .onConflictDoUpdate({
          target: [
            instagramProfiles.tenantId,
            instagramProfiles.accountId,
            instagramProfiles.sender,
          ],
          set: {
            username: sql`excluded.username`,
            picture: sql`excluded.picture`,
            refreshedAt: sql`now()`,
          },
        }),
    );
  }

  return { names, pictures };
}
