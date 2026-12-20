import { sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  text,
  timestamp,
  index,
  check,
  boolean,
  unique,
  primaryKey,
  pgPolicy,
} from "drizzle-orm/pg-core";

import { user } from "./auth";
export * from "./auth";
export const tenants = pgTable("tenants", {
  id: uuid().defaultRandom().primaryKey(),
  name: text().notNull(),
});
export const membership = pgTable("membership", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id),
  owner: boolean().notNull().default(false),
});
const tenantId = () =>
  uuid("tenant_id")
    .notNull()
    .references(() => tenants.id);
const tenantPolicy = () =>
  pgPolicy("tenant_boundary", {
    using: sql`tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid`,
    withCheck: sql`tenant_id = nullif(current_setting('app.tenant_id',true),'')::uuid`,
  });
export const connectors = pgTable(
  "connectors",
  {
    tenantId: tenantId(),
    kind: text().notNull(),
    enabled: boolean().default(false).notNull(),
    config: text().notNull(),
    version: uuid().defaultRandom().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.kind] }), tenantPolicy()],
);

export const messages = pgTable(
  "workspace_messages",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    thread: uuid().notNull(),
    providerId: text("provider_id"),
    internetId: text("internet_id"),
    sender: text().notNull(),
    recipient: text().notNull(),
    subject: text().notNull(),
    body: text().notNull(),
    status: text({ enum: ["received", "pending", "sent", "failed"] }).notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [
    tenantPolicy(),
    unique("tenant_provider").on(t.tenantId, t.providerId),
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
export const settlements = pgTable(
  "workspace_settlements",
  {
    tenantId: tenantId(),
    thread: uuid().notNull(),
    receivedDigest: text("received_digest").notNull(),
    settledAt: timestamp("settled_at", { withTimezone: true })
      .defaultNow()
      .notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.thread] }), tenantPolicy()],
);

// Private handoff context never enters the mail or delivery tables.
export const notes = pgTable(
  "workspace_notes",
  {
    id: uuid().defaultRandom().primaryKey(),
    tenantId: tenantId(),
    thread: uuid().notNull(),
    author: text().notNull(),
    body: text().notNull(),
    created_at: timestamp({ withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [tenantPolicy(), index("note_thread_time").on(t.thread, t.created_at)],
);
export type InternalNote = Omit<
  typeof notes.$inferSelect,
  "tenantId" | "created_at"
> & {
  created_at: string;
};
