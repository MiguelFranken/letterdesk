import { waitUntil } from "@vercel/functions";
import { and, eq } from "drizzle-orm";

import { draftRuns } from "@letterdesk/database/schema";

import { firstTurn, retireSession } from "../agent/session";
import { scoped } from "../db";
import type { Transaction } from "../db";
import { list } from "../mcp/store";
import { draftRequest } from "./request";
import { runningDraft } from "./scope";
import { agentClient, cancelDraft } from "./session";
import { addReplyDraft, lockThread, unanswered } from "./store";

type Context = NonNullable<Awaited<ReturnType<typeof runningDraft>>>;

async function draftReply({ settings, run, userId }: Context, direct: boolean) {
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
  const message = draftRequest(settings.instructions);
  const idle = run.session;
  const reusable =
    idle?.preparedUntil &&
    idle.preparedUntil > Date.now() &&
    idle.userId === userId;

  if (idle && !reusable) {
    waitUntil(cancelDraft(run.tenantId, run));
  }

  const started = performance.now();
  const { session, delivery, prewarmed } = await firstTurn(
    client,
    message,
    reusable ? idle.id : undefined,
  );

  const admitted = performance.now();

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

    console.info("Automatic draft timing", {
      channel: direct ? "instagram" : "email",
      prewarmed,
      admissionMs: Math.round(admitted - started),
      totalMs: Math.round(performance.now() - started),
    });

    return result.reply;
  } finally {
    retireSession(session);
  }
}

export async function generateDraft(
  tenant: string,
  id: string,
  direct: boolean,
) {
  const claimed = await scoped(tenant, (tx) =>
    tx
      .update(draftRuns)
      .set({ status: "running" })
      .where(and(eq(draftRuns.id, id), eq(draftRuns.status, "queued")))
      .returning({ id: draftRuns.id, session: draftRuns.session }),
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
      if (claimed[0].session) {
        waitUntil(cancelDraft(tenant, claimed[0]));
      }

      return;
    }

    const text = await draftReply(context, direct);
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
