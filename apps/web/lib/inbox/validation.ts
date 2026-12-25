import { z } from "zod";

import { replyText } from "@letterdesk/api-contract";

const mailbox = z
  .email()
  .max(254)
  .refine((v) => v === v.toLowerCase());

const header = z
  .string()
  .max(998)
  .regex(/^[^\r\n]*$/)
  .nullable();

export const inbound = z.object({
  id: z.string().min(1).max(255),
  sender: mailbox,
  recipient: mailbox,
  subject: z.string().max(8192),
  text: z.string().max(4_000_000),
  messageId: header,
  parent: header,
  createdAt: z
    .string()
    .regex(
      /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}(:?\d{2})?)$/,
    )
    .pipe(z.coerce.date())
    .transform((d) => d.toISOString()),
});

export const replyInput = z.object({
  thread: z.uuid(),
  text: replyText,
  id: z.uuid(),
});

export const emailEvent = z.object({
  type: z.literal("email.received"),
  data: z.object({ email_id: z.uuid() }),
});

export const settlementInput = z.object({
  thread: z.uuid(),
  settled: z.boolean(),
  received: z.array(z.uuid()).min(1),
  digest: z
    .string()
    .regex(/^[a-f0-9]{64}$/)
    .optional(),
});

export const noteInput = z.strictObject({
  id: z.uuid().optional(),
  thread: z.uuid(),
  body: z.string().trim().min(1).max(10_000),
});
