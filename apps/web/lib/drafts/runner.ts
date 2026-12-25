import { and, eq } from "drizzle-orm";
import { Client } from "eve/client";

import { draftRuns } from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { list } from "../mcp/store";
import { runningDraft } from "./scope";
import { addReplyDraft, lockThread, unanswered } from "./store";

type Context = NonNullable<Awaited<ReturnType<typeof runningDraft>>>;

function agentClient(scope: object, zone = "UTC") {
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
    await client.sessions.attach(session.id).cancel({
      signal: AbortSignal.timeout(5000),
    });
  } catch {
    // The superseded run already lost its right to publish in Postgres.
    console.warn("Could not interrupt a superseded draft");
  }
}

async function draftReply({ settings, run, userId }: Context) {
  const hasLookup =
    settings.connectorIds.length > 0 &&
    (await list({ tenant: run.tenantId, userId })).some(
      (server) =>
        settings.connectorIds.includes(server.id) &&
        server.tools.some((tool) => tool.mode === "allow" && tool.readOnly),
    );

  const scope = {
    tenant: run.tenantId,
    team: run.teamId,
    thread: run.thread,
    run: run.id,
    userId,
    server: hasLookup ? "all" : undefined,
    expires: Date.now() + 240_000,
  };

  const client = agentClient(scope, settings.zone);
  const { session, delivery } = await client.sessions.create({
    message: JSON.stringify({
      request:
        "Write one reply covering every outstanding request across all messages marked awaitingReply. Use the entire exchange for context.",
      guidance: settings.instructions,
    }),
  });

  try {
    // A follow-up may have committed while Eve was opening this session.
    const registered = await scoped(run.tenantId, (tx) =>
      tx
        .update(draftRuns)
        .set({ session: { id: session.id, userId } })
        .where(and(eq(draftRuns.id, run.id), eq(draftRuns.status, "running")))
        .returning({ id: draftRuns.id }),
    );

    if (!registered.length) {
      await session.cancel({ signal: AbortSignal.timeout(5000) });

      return;
    }

    const result = await delivery.result({
      signal: AbortSignal.timeout(90_000),
    });

    if (result.status !== "completed" || !result.reply?.trim()) {
      throw Error("No draft");
    }

    return result.reply;
  } finally {
    await session.end().catch(() => undefined);
  }
}

export async function generateDraft(tenant: string, id: string) {
  const claimed = await scoped(tenant, (tx) =>
    tx
      .update(draftRuns)
      .set({ status: "running" })
      .where(and(eq(draftRuns.id, id), eq(draftRuns.status, "queued")))
      .returning({ id: draftRuns.id }),
  );

  if (!claimed.length) {
    return;
  }

  async function finish(tx: Transaction, status: string) {
    await tx
      .update(draftRuns)
      .set({ status, session: null, finished: new Date() })
      .where(and(eq(draftRuns.id, id), eq(draftRuns.status, "running")));
  }

  try {
    const context = await scoped(tenant, async (tx) => {
      const row = await runningDraft(tx, id);
      if (
        row &&
        (await unanswered(tx, row.run.thread, row.run.target ?? row.run.source))
      ) {
        return row;
      }

      await finish(tx, "skipped");
    });

    if (!context) {
      return;
    }

    const text = await draftReply(context);
    if (!text) {
      return;
    }

    await scoped(tenant, async (tx) => {
      // Take locks in the same order as inbound processing. A stale run
      // must never replace a newer draft, even if its model finishes last.
      await lockThread(tx, tenant, context.run.thread);
      const current = await runningDraft(tx, id);
      if (!current) {
        return finish(tx, "skipped");
      }

      const { teamId, thread, source } = current.run;
      const applied = await addReplyDraft(
        tx,
        tenant,
        teamId,
        thread,
        current.run.target ?? source,
        text,
      );

      await finish(tx, applied ? "completed" : "skipped");
    });
  } catch {
    await scoped(tenant, (tx) => finish(tx, "failed"));
  }
}
