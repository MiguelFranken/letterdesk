import { and, eq, isNull } from "drizzle-orm";
import { Client } from "eve/client";

import { draftRuns } from "@letterdesk/database/schema";

import { retireSession } from "../agent/session";
import { scoped } from "../db";
import { queuedDraft } from "./scope";

export function agentClient(
  scope: {
    tenant: string;
    run: string;
    userId: string;
    team?: string;
    thread?: string;
  },
  zone = "UTC",
) {
  const baseUrl = process.env.BETTER_AUTH_URL;
  const bearer = process.env.LETTERDESK_EVE_SECRET;
  if (!baseUrl || !bearer || bearer.length < 32) {
    throw Error("Agent unavailable");
  }

  return new Client({
    baseUrl,
    auth: { bearer },
    headers: {
      "x-letterdesk-zone": zone,
      "x-letterdesk-scope": JSON.stringify(scope),
    },
    redirect: "manual",
  });
}

export type Superseded = Pick<typeof draftRuns.$inferSelect, "id" | "session">;

export async function cancelDraft(tenant: string, { id, session }: Superseded) {
  if (!session) {
    return;
  }

  try {
    const client = agentClient({ tenant, run: id, userId: session.userId });
    const handle = client.sessions.attach(session.id);
    if (session.preparedUntil) {
      await handle.end({ signal: AbortSignal.timeout(5000) });

      return;
    }

    await handle.cancel({
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // The superseded run already lost its right to publish in Postgres.
    console.warn("Could not interrupt a superseded draft");
  }
}

// Run alongside the Instagram workflow's quiet period. The workflow never
// waits on this request. Only the first session registered before claim wins.
export async function prepareDraft(tenant: string, id: string) {
  try {
    const context = await scoped(tenant, (tx) => queuedDraft(tx, id));
    if (!context || context.run.session) {
      return;
    }

    const { run, settings, userId } = context;
    // The first message supplies fresh connector permissions and context.
    // An idle session has no tool grant or customer content.
    const client = agentClient(
      { tenant, run: id, userId, team: run.teamId, thread: run.thread },
      settings.zone,
    );

    const { session } = await client.sessions.create({
      signal: AbortSignal.timeout(5000),
    });

    let saved = false;
    try {
      const rows = await scoped(tenant, (tx) =>
        tx
          .update(draftRuns)
          .set({
            session: {
              id: session.id,
              userId,
              preparedUntil: Date.now() + 90_000,
            },
          })
          .where(
            and(
              eq(draftRuns.id, id),
              eq(draftRuns.status, "queued"),
              isNull(draftRuns.session),
            ),
          )
          .returning({ id: draftRuns.id }),
      );

      saved = rows.length > 0;
    } finally {
      if (!saved) {
        retireSession(session);
      }
    }
  } catch {
    // The ordinary first turn remains available after a preparation failure.
    console.warn("Draft session preparation unavailable");
  }
}
