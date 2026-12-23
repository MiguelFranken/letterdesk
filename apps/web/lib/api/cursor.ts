import { ORPCError } from "@orpc/server";
import { z } from "zod";

// Keep the original tuple on the wire. PostgreSQL timestamps include
// microseconds that would be lost by a round trip through a JavaScript Date.
const cursor = z.tuple([
  z.iso.datetime({ offset: true }),
  z.uuid(),
  z.number().int().min(0).max(4_000_000),
]);

export function decodeCursor(value?: string) {
  if (!value) {
    return null;
  }

  try {
    const json = Buffer.from(value, "base64url").toString();
    const [time, id, offset] = cursor.parse(JSON.parse(json));

    return { time, id, offset };
  } catch {
    throw new ORPCError("BAD_REQUEST");
  }
}

export function encodeCursor(time: string, id: string, offset = 0) {
  const json = JSON.stringify([time, id, offset]);

  return Buffer.from(json).toString("base64url");
}
