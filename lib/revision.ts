import { createHash } from "node:crypto";
import type { MessageRow } from "@/db/schema";

// Mail content is immutable. Delivery status is the only mutable field displayed.
export function inboxRevision(rows: Pick<MessageRow, "id" | "status">[]) {
  const digest = createHash("sha256");
  for (const key of rows.map((m) => m.id + ":" + m.status).sort())
    digest.update(key + "\n");
  return digest.digest("hex");
}
