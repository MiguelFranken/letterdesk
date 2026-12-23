"use server";
import { z } from "zod";
import { seal, unseal } from "@/lib/vault";
import { queueReply, settle } from "@/lib/api/commands";
import { lockThread } from "@/lib/reply-drafts";
import { lockPolicy } from "@/lib/decisions/store";
import { receivedDigest } from "@/lib/inbox/revision";
import { decisionJobs, drafts, messages, notes } from "@/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import { noteInput, replyInput, settlementInput } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { scoped } from "@/lib/db";
import { requireIdentity } from "@/lib/session";
import { receive } from "@/lib/process";

import { active, resendAdapter, saveChannel } from "@/lib/channels/resend";

export async function configure(form: FormData) {
  const who = await requireIdentity();
  if (!who.owner) throw Error("Forbidden");
  const ok = await saveChannel(who.tenant, form);
  if (ok) {
    revalidatePath("/settings", "layout");
    revalidatePath("/");
  }
  return ok;
}

export async function sync() {
  const { tenant } = await requireIdentity();
  const { config, version } = await active(tenant);
  if (config.mode === "bridge") throw Error("Manual import disabled");
  const { data, error } = await resendAdapter
    .client(config)
    .emails.receiving.list({ limit: 20 });
  if (error) throw Error("Sync failed");
  const ids = data.data
    .filter((m) =>
      (m.received_for?.length ? m.received_for : m.to).some(
        (v) => v.toLowerCase() === config.address,
      ),
    )
    .map((m) => m.id)
    .reverse();
  if (!ids.length) return 0;
  const existing = await scoped(tenant, (tx) =>
    tx
      .select({ providerId: messages.providerId })
      .from(messages)
      .where(inArray(messages.providerId, ids)),
  );
  const fresh = ids.filter((id) => !existing.some((m) => m.providerId === id));
  for (const id of fresh) await start(receive, [tenant, version, id]);
  return fresh.length;
}

const reviewSchema = z.object({
  original: z.string().max(30000).optional(),
  id: z.uuid(),
  version: z.uuid(),
  text: replyInput.shape.text,
});
export async function reviewDraft(data: z.infer<typeof reviewSchema>) {
  const { tenant, team, userId, name } = await requireIdentity();
  const { id, version, text, original } = reviewSchema.parse(data);
  const next = crypto.randomUUID();
  const [saved] = await scoped(tenant, (tx) =>
    tx
      .update(drafts)
      .set({
        body: text,
        version: next,
        // Reviewing an unchanged draft must preserve its last editor.
        editedBy: sql`case when ${drafts.body} <> ${text} then ${name} else ${drafts.editedBy} end`,
      })
      .where(
        and(
          eq(drafts.teamId, team),
          eq(drafts.id, id),
          eq(drafts.version, version),
        ),
      )
      .returning({ thread: drafts.thread }),
  );
  if (!saved) throw Error("Draft changed");
  const ticket = seal(tenant, "review:" + team + ":" + userId, {
    thread: saved.thread,
    original,
    id,
    version: next,
    expires: Date.now() + 300000,
  });
  revalidatePath("/");
  return { ticket, version: next };
}
export async function discardDraft(id: string, version: string) {
  const { tenant, team } = await requireIdentity();
  const removed = await scoped(tenant, (tx) =>
    tx
      .delete(drafts)
      .where(
        and(
          eq(drafts.teamId, team),
          eq(drafts.id, z.uuid().parse(id)),
          eq(drafts.version, z.uuid().parse(version)),
        ),
      )
      .returning({ id: drafts.id }),
  );
  if (!removed.length) throw Error("Draft changed");
  revalidatePath("/");
}
export async function confirmDraft(ticket: string) {
  const { tenant, team, userId } = await requireIdentity();
  const approved = z
    .object({
      thread: z.uuid(),
      id: z.uuid(),
      version: z.uuid(),
      original: z.string().max(30000).optional(),
      expires: z.number().min(Date.now()),
    })
    .parse(
      unseal(
        tenant,
        "review:" + team + ":" + userId,
        z.string().max(180000).parse(ticket),
      ),
    );
  await queueReply(
    tenant,
    approved.thread,
    approved.id,
    {
      ...approved,
      team,
    },
    undefined,
    { team, draft: approved.original },
  );
  revalidatePath("/");
}
export async function reply(
  thread: string,
  text: string,
  id: string,
  source?: string,
  original?: string,
) {
  const { tenant, team } = await requireIdentity();
  await queueReply(
    tenant,
    thread,
    id,
    text,
    z.uuid().optional().parse(source),
    { team, draft: z.string().max(30000).optional().parse(original) },
  );
  revalidatePath("/");
}
export async function setSettled(input: unknown) {
  const { tenant } = await requireIdentity();
  const { thread, settled, received } = settlementInput.parse(input);
  const digest = receivedDigest(received);
  const ok = await settle(tenant, thread, settled, digest);
  revalidatePath("/");
  return ok;
}
export async function addNote(input: unknown) {
  const { tenant, name } = await requireIdentity();
  const data = noteInput.parse(input);
  await scoped(tenant, async (tx) => {
    const [parent] = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(
        and(eq(messages.thread, data.thread), eq(messages.status, "received")),
      )
      .limit(1);
    if (!parent) throw Error("Unknown thread");
    await tx.insert(notes).values({ ...data, tenantId: tenant, author: name });
  });
  revalidatePath("/");
}

export async function cancelAutoSettlement(source: string, deadline: string) {
  const { tenant } = await requireIdentity();
  z.uuid().parse(source);
  z.iso.datetime().parse(deadline);

  return scoped(tenant, async (tx) => {
    await lockPolicy(tx, tenant);
    const [message] = await tx
      .select({ thread: messages.thread })
      .from(messages)
      .where(eq(messages.id, source));
    if (!message) return false;

    await lockThread(tx, tenant, message.thread);
    const updated = await tx
      .update(messages)
      .set({ autoSettlement: null })
      .where(
        and(eq(messages.id, source), eq(messages.autoSettlement, deadline)),
      )
      .returning({ id: messages.id });
    if (!updated.length) return false;

    await tx
      .update(decisionJobs)
      .set({ status: "cancelled" })
      .where(
        and(
          eq(decisionJobs.source, source),
          eq(decisionJobs.status, "scheduled"),
        ),
      );
    return true;
  });
}
