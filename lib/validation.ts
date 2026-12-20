import { z } from "zod";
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
  text: z.string().max(4000000),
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
  text: z.string().trim().min(1).max(30000),
  id: z.uuid(),
});
export const emailEvent = z.object({
  type: z.literal("email.received"),
  data: z.object({ email_id: z.uuid() }),
});
export const passwordInput = z.string().min(1).max(512);
export const settlementInput = z.object({
  thread: z.uuid(),
  settled: z.boolean(),
  received: z.array(z.uuid()).min(1),
});
export const noteInput = z.strictObject({
  thread: z.uuid(),
  author: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .regex(/^[^\r\n]+$/),
  body: z.string().trim().min(1).max(10000),
});
