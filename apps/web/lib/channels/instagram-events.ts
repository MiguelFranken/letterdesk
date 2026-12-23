import { createHmac, timingSafeEqual } from "node:crypto";

import { z } from "zod";

import type { inbound } from "../inbox/validation";
import { instagramAddress } from "./instagram";

const envelope = z.object({
  object: z.literal("instagram"),
  entry: z.array(
    z.object({
      id: z.string(),
      messaging: z.array(z.unknown()).optional(),
      standby: z.array(z.unknown()).optional(),
    }),
  ),
});

const event = z.object({
  sender: z.object({ id: z.string().regex(/^\d{1,32}$/) }),
  recipient: z.object({ id: z.string() }),
  timestamp: z.number().int().positive().max(8_640_000_000_000_000),
  message: z.object({
    mid: z.string().min(1),
    text: z.string().optional(),
    attachments: z.array(z.unknown()).optional(),
    is_echo: z.boolean().optional(),
    is_deleted: z.boolean().optional(),
    is_self: z.boolean().optional(),
  }),
});

export function verifySignature(
  body: Buffer,
  signature: string,
  secret: string,
) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) {
    return false;
  }

  const expected = createHmac("sha256", secret).update(body).digest();

  return timingSafeEqual(expected, Buffer.from(signature.slice(7), "hex"));
}

export function directMessages(body: Buffer) {
  return normalizeMessages(JSON.parse(body.toString("utf8")));
}

export function normalizeMessages(data: unknown) {
  const payload = envelope.parse(data);
  const messages: Array<z.infer<typeof inbound> & { accountId: string }> = [];

  for (const entry of payload.entry) {
    const accountId = entry.id;

    // Meta can deliver the same mid via either stream when control changes.
    // Both use the same provider ID so the inbox deduplicates retries.
    for (const item of [...(entry.messaging ?? []), ...(entry.standby ?? [])]) {
      const parsed = event.safeParse(item);
      if (!parsed.success) {
        continue;
      }

      const { sender, recipient, message, timestamp } = parsed.data;
      if (
        recipient.id !== accountId ||
        sender.id === accountId ||
        message.is_echo ||
        message.is_self ||
        message.is_deleted
      ) {
        continue;
      }

      const parts = [message.text?.trim()];
      if (message.attachments?.length) {
        parts.push("[Open Instagram to view attachments]");
      }

      const text = parts.filter(Boolean).join("\n");
      if (text) {
        messages.push({
          accountId,
          id: "instagram:" + accountId + ":" + message.mid,
          sender: instagramAddress(sender.id),
          recipient: instagramAddress(accountId),
          subject: "Instagram DM",
          text,
          messageId: null,
          parent: null,
          createdAt: new Date(timestamp).toISOString(),
        });
      }
    }
  }

  return messages.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}
