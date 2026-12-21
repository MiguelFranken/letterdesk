"use server";
import { z } from "zod";
import { seal, unseal } from "@/lib/vault";
import { lockThread, unanswered } from "@/lib/reply-drafts";
import { drafts } from "@/db/schema";
import { receivedDigest } from "@/lib/revision";
import { messages, notes, settlements } from "@/db/schema";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { noteInput, replyInput, settlementInput } from "@/lib/validation";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { scoped } from "@/lib/db";
import { requireIdentity } from "@/lib/session";
import { deliver, receive } from "@/lib/process";
import { subjectLine } from "@/lib/mail";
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
  id: z.uuid(),
  version: z.uuid(),
  text: replyInput.shape.text,
});
export async function reviewDraft(data: z.infer<typeof reviewSchema>) {
  const { tenant, team, userId, name } = await requireIdentity();
  const { id, version, text } = reviewSchema.parse(data);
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
      expires: z.number().min(Date.now()),
    })
    .parse(
      unseal(
        tenant,
        "review:" + team + ":" + userId,
        z.string().max(2048).parse(ticket),
      ),
    );
  return queueReply(tenant, approved.thread, approved.id, {
    ...approved,
    team,
  });
}
export async function reply(thread: string, text: string, id: string) {
  const { tenant } = await requireIdentity();
  return queueReply(tenant, thread, id, text);
}
async function queueReply(
  tenant: string,
  thread: string,
  id: string,
  content: string | { team: string; version: string },
) {
  const { config, version } = await active(tenant);
  const inserted = await scoped(tenant, async (tx) => {
    await lockThread(tx, tenant, z.uuid().parse(thread));
    let text: string;
    if (typeof content === "string") text = content;
    else {
      const [saved] = await tx
        .select()
        .from(drafts)
        .where(
          and(
            eq(drafts.thread, thread),
            eq(drafts.teamId, content.team),
            eq(drafts.version, content.version),
            eq(drafts.id, id),
          ),
        )
        .for("update");
      if (!saved || !(await unanswered(tx, thread, saved.source)))
        throw Error("Draft changed");
      text = saved.body;
    }
    const input = replyInput.parse({ thread, text, id });

    const [m] = await tx
      .select({ sender: messages.sender, subject: messages.subject })
      .from(messages)
      .where(
        and(
          eq(messages.thread, input.thread),
          eq(messages.recipient, config.address),
          eq(messages.status, "received"),
        ),
      )
      .orderBy(desc(messages.created_at))
      .limit(1);
    if (!m) throw Error("Unknown thread");
    const queued = await tx
      .insert(messages)
      .values({
        tenantId: tenant,
        id: input.id,
        thread: input.thread,
        sender: config.address,
        recipient: m.sender,
        subject: subjectLine(m.subject),
        body: input.text,
        status: "pending",
      })
      .onConflictDoNothing()
      .returning({ id: messages.id });
    if (queued.length) await tx.delete(drafts).where(eq(drafts.thread, thread));
    return queued;
  });
  if (inserted.length) {
    try {
      await start(deliver, [tenant, version, id]);
    } catch {
      await scoped(tenant, (tx) =>
        tx
          .update(messages)
          .set({ status: "failed" })
          .where(and(eq(messages.id, id), eq(messages.status, "pending"))),
      );
    }
  }
  revalidatePath("/");
}
export async function setSettled(input: unknown) {
  const { tenant } = await requireIdentity();
  const { thread, settled, received } = settlementInput.parse(input);
  const digest = receivedDigest(received);
  const ok = await scoped(tenant, async (tx) => {
    const rows = await tx
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.thread, thread), eq(messages.status, "received")));
    if (receivedDigest(rows.map((m) => m.id)) !== digest) return false;
    if (settled)
      await tx
        .insert(settlements)
        .values({ tenantId: tenant, thread, receivedDigest: digest })
        .onConflictDoUpdate({
          target: [settlements.tenantId, settlements.thread],
          set: { receivedDigest: digest, settledAt: new Date() },
        });
    else
      await tx
        .delete(settlements)
        .where(
          and(
            eq(settlements.thread, thread),
            eq(settlements.receivedDigest, digest),
          ),
        );
    return true;
  });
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
