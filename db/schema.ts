import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  check,
} from "drizzle-orm/pg-core";

export const messages = pgTable(
  "messages",
  {
    id: uuid().defaultRandom().primaryKey(),
    thread: uuid().notNull(),
    providerId: text("provider_id").unique("messages_provider_id_key"),
    internetId: text("internet_id"),
    sender: text().notNull(),
    recipient: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    status: text({ enum: ["received", "pending", "sent", "failed"] }).notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    check(
      "messages_status_check",
      sql`${t.status} in ('received','pending','sent','failed')`,
    ),
    index("thread_time").on(t.thread, t.created_at),
    index("internet_id").on(t.internetId),
  ],
);
export type MessageRow = typeof messages.$inferSelect;

// A snapshot of incoming IDs avoids reopening on webhook retries or hiding late arrivals.
export const settlements = pgTable("thread_settlements", {
  thread: uuid().primaryKey(),
  receivedDigest: text("received_digest").notNull(),
  settledAt: timestamp("settled_at", { withTimezone: true })
    .defaultNow()
    .notNull(),
});

// Private handoff context never enters the mail or delivery tables.
export const notes = pgTable(
  "conversation_notes",
  {
    id: uuid().defaultRandom().primaryKey(),
    thread: uuid().notNull(),
    author: text().notNull(),
    body: text().notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [index("note_thread_time").on(t.thread, t.created_at)],
);
export type InternalNote = Omit<typeof notes.$inferSelect, "created_at"> & {
  created_at: string;
};
