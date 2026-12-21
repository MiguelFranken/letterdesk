import { Client } from "eve/client";
import { and, eq } from "drizzle-orm";
import { runs } from "@/db/schema";
import { scoped, type Transaction } from "./db";
import { list } from "./mcp/store";
import { runningRule } from "./automation-scope";
import { addReplyDraft, unanswered } from "./reply-drafts";

type Context = NonNullable<Awaited<ReturnType<typeof runningRule>>>;
async function draftReply({ rule, run, userId }: Context) {
  const baseUrl = process.env.BETTER_AUTH_URL,
    bearer = process.env.LETTERDESK_EVE_SECRET;
  if (!baseUrl || !bearer || bearer.length < 32)
    throw Error("Agent unavailable");
  const hasLookup =
    rule.connectorIds.length > 0 &&
    (await list({ tenant: run.tenantId, userId })).some(
      (server) =>
        rule.connectorIds.includes(server.id) &&
        server.tools.some((tool) => tool.mode === "allow" && tool.readOnly),
    );
  const scope = {
    tenant: run.tenantId,
    team: run.teamId,
    thread: run.thread,
    run: run.id,
    userId,
    server: hasLookup ? "all" : undefined,
    expires: Date.now() + 240000,
  };
  const client = new Client({
    baseUrl,
    auth: { bearer },
    headers: {
      "x-letterdesk-zone": rule.zone,
      "x-letterdesk-scope": JSON.stringify(scope),
    },
    redirect: "manual",
  });
  const { session, delivery } = await client.sessions.create({
    message: JSON.stringify({
      request: "Draft a reply using the entire exchange.",
      guidance: rule.instructions,
    }),
  });
  try {
    const result = await delivery.result({
      signal: AbortSignal.timeout(90000),
    });
    if (result.status !== "completed" || !result.reply?.trim())
      throw Error("No draft");
    const text = result.reply;
    return (tx: Transaction) =>
      addReplyDraft(tx, run.tenantId, run.teamId, run.thread, run.source, text);
  } finally {
    await session.end().catch(() => undefined);
  }
}
const actions: Record<string, typeof draftReply> = {
  "draft-reply": draftReply,
};

export async function executeRun(tenant: string, id: string) {
  const claimed = await scoped(tenant, (tx) =>
    tx
      .update(runs)
      .set({ status: "running" })
      .where(and(eq(runs.id, id), eq(runs.status, "queued")))
      .returning({ id: runs.id }),
  );
  if (!claimed.length) return;
  async function finish(tx: Transaction, status: string) {
    await tx
      .update(runs)
      .set({ status, finished: new Date() })
      .where(eq(runs.id, id));
  }
  try {
    const context = await scoped(tenant, async (tx) => {
      const row = await runningRule(tx, id);
      if (row && (await unanswered(tx, row.run.thread, row.run.source)))
        return row;
      await finish(tx, "skipped");
    });
    if (!context) return;
    const apply = await actions[context.rule.action](context);
    await scoped(tenant, async (tx) => {
      const current = await runningRule(tx, id);
      const applied = current && (await apply(tx));
      await finish(tx, applied ? "completed" : "skipped");
    });
  } catch {
    await scoped(tenant, (tx) => finish(tx, "failed"));
  }
}
