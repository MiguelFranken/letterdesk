"use server";
import { receivedDigest } from "@/lib/revision";
import { messages, notes, settlements } from "@/db/schema";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
  noteInput,
  passwordInput,
  replyInput,
  settlementInput,
} from "@/lib/validation";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { start } from "workflow/api";
import { db, mail } from "@/lib/db";
import { authenticated, login } from "@/lib/session";
import { deliver, receive } from "@/lib/process";
import { address, subjectLine } from "@/lib/mail";

export async function unlock(form: FormData) {
  const parsed = passwordInput.safeParse(form.get("password"));
  if (!parsed.success || !(await login(parsed.data))) return false;
  revalidatePath("/");
  return true;
}
export async function logout() {
  (await cookies()).delete("session");
  revalidatePath("/");
}
async function mailbox() {
  if (
    !(await authenticated()) ||
    !process.env.RESEND_API_KEY ||
    !process.env.INBOX_ADDRESS
  )
    throw Error("Unavailable");
  return address(process.env.INBOX_ADDRESS);
}
export async function sync() {
  if (process.env.LETTERDESK_BRIDGE_SECRET)
    throw Error("Manual import disabled");
  const inbox = await mailbox();
  const { data, error } = await mail().emails.receiving.list({ limit: 20 });
  if (error) throw Error(error.name);
  const ids = data.data
    .filter((m) =>
      (m.received_for?.length ? m.received_for : m.to).some(
        (v) => v.toLowerCase() === inbox,
      ),
    )
    .map((m) => m.id)
    .reverse();
  if (!ids.length) return 0;
  const existing = await db()
    .select({ providerId: messages.providerId })
    .from(messages)
    .where(inArray(messages.providerId, ids));
  const fresh = ids.filter((id) => !existing.some((m) => m.providerId === id));
  for (const id of fresh) await start(receive, [id]);
  return fresh.length;
}
export async function reply(thread: string, text: string, id: string) {
  const inbox = await mailbox();
  const input = replyInput.parse({ thread, text, id });
  const database = db();
  const [m] = await database
    .select()
    .from(messages)
    .where(
      and(
        eq(messages.thread, input.thread),
        eq(messages.recipient, inbox),
        eq(messages.status, "received"),
      ),
    )
    .orderBy(desc(messages.created_at))
    .limit(1);
  if (!m) throw Error("Unknown thread");
  const inserted = await database
    .insert(messages)
    .values({
      id: input.id,
      thread: input.thread,
      sender: inbox,
      recipient: m.sender,
      subject: subjectLine(m.subject),
      body: input.text,
      status: "pending",
    })
    .onConflictDoNothing()
    .returning({ id: messages.id });
  if (inserted.length) {
    try {
      await start(deliver, [input.id]);
    } catch {
      await database
        .update(messages)
        .set({ status: "failed" })
        .where(and(eq(messages.id, input.id), eq(messages.status, "pending")));
    }
  }
  revalidatePath("/");
}

export async function setSettled(input: unknown) {
  if (!(await authenticated())) throw Error("Unavailable");
  const { thread, settled, received } = settlementInput.parse(input);
  const database = db();
  const digest = receivedDigest(received);
  if (settled) {
    const rows = await database
      .select({ id: messages.id })
      .from(messages)
      .where(and(eq(messages.thread, thread), eq(messages.status, "received")));
    if (receivedDigest(rows.map((m) => m.id)) !== digest) {
      revalidatePath("/");
      return false;
    }
    await database
      .insert(settlements)
      .values({ thread, receivedDigest: digest })
      .onConflictDoUpdate({
        target: settlements.thread,
        set: { receivedDigest: digest, settledAt: new Date() },
      });
  } else {
    await database
      .delete(settlements)
      .where(
        and(
          eq(settlements.thread, thread),
          eq(settlements.receivedDigest, digest),
        ),
      );
  }
  revalidatePath("/");
  return true;
}

export async function addNote(input: unknown) {
  if (!(await authenticated())) throw Error("Unavailable");
  const data = noteInput.parse(input);
  const database = db();
  const [parent] = await database
    .select({ id: messages.id })
    .from(messages)
    .where(
      and(eq(messages.thread, data.thread), eq(messages.status, "received")),
    )
    .limit(1);
  if (!parent) throw Error("Unknown thread");
  await database.insert(notes).values({ ...data, author: "Team" });
  revalidatePath("/");
}
