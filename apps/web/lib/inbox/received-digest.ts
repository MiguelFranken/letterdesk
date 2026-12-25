import { createHash } from "node:crypto";

export function receivedDigest(ids: Array<string>) {
  return createHash("sha256")
    .update([...ids].sort().join(","))
    .digest("hex");
}
