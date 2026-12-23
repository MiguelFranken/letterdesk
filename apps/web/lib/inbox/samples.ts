import type { Message } from "./mail";

export const samples: Array<Message> = [
  [
    "mira",
    "Spring workshop dates",
    "Hi there,\n\nI’m planning a weekend with my sister in April. Do you have any Saturday workshops with two spots left? We’re both complete beginners.\n\nThanks so much,\nMira",
  ],
  [
    "leo",
    "Gift voucher",
    "Could you send a printable version of the voucher? It’s a birthday present.",
  ],
  [
    "sara",
    "Private group booking",
    "Hi! Would it be possible to book a private session for eight people in June?",
  ],
].map(([name, subject, body], i) => ({
  id: name,
  thread: name,
  sender: name + "@example.com",
  recipient: name === "sara" ? "groups@example.org" : "hello@example.org",
  body,
  subject,
  status: "received",
  created_at: "2026-04-0" + (9 - i) + "T10:00:00Z",
}));
