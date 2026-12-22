import { createHash } from "node:crypto";
import type { MessageRow } from "@/db/schema";

export function receivedDigest(ids: string[]) {
  return createHash("sha256")
    .update([...ids].sort().join(","))
    .digest("hex");
}
type RevisionRow = Pick<MessageRow, "id" | "status"> & {
  autoSettlement?: string | null;
  settlement?: string | null;
};
export function inboxRevision(
  rows: RevisionRow[],
  notes: { id: string }[] = [],
  drafts: { version: string }[] = [],
  decisions?: {
    version: string | null;
    records: Record<string, { version: string }>;
    teams: { id: string; name: string }[];
  },
) {
  const digest = createHash("sha256");
  for (const key of rows
    .map((m) =>
      [m.id, m.status, m.settlement ?? "", m.autoSettlement ?? ""].join(":"),
    )
    .sort())
    digest.update(key + "\n");
  for (const id of notes.map((n) => n.id).sort())
    digest.update("note:" + id + "\n");
  for (const version of drafts.map((d) => d.version).sort())
    digest.update("draft:" + version + "\n");
  if (decisions) {
    if (decisions.version) digest.update("policy:" + decisions.version + "\n");
    for (const v of Object.values(decisions.records)
      .map((r) => r.version)
      .sort())
      digest.update("metadata:" + v + "\n");
    for (const team of decisions.teams.map((t) => t.id + ":" + t.name).sort())
      digest.update("team:" + team + "\n");
  }
  return digest.digest("hex");
}
export function settledThreads(rows: (RevisionRow & { thread: string })[]) {
  const received = new Map<string, string[]>();
  for (const row of rows) {
    if (!row.settlement || row.status !== "received") continue;
    const group = received.get(row.thread) ?? [];
    group.push(row.id);
    received.set(row.thread, group);
  }
  const snapshots = new Map(rows.map((row) => [row.thread, row.settlement]));
  return Array.from(received)
    .filter(([id, ids]) => receivedDigest(ids) === snapshots.get(id))
    .map(([id]) => id);
}
