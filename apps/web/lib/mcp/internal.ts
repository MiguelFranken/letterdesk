import { timingSafeEqual } from "node:crypto";

import { z } from "zod";

export const scopeSchema = z.object({
  tenant: z.uuid(),
  team: z.uuid(),
  run: z.uuid().optional(),
  thread: z.uuid(),
  userId: z.string().min(1),
  server: z.union([z.uuid(), z.literal("all")]).optional(),
  expires: z.number().refine((n) => Date.now() < n),
});

export function internal(req: Request) {
  const key = process.env.LETTERDESK_EVE_SECRET;
  const auth = Buffer.from(req.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + key);

  return (
    !!key &&
    key.length >= 32 &&
    auth.length === expected.length &&
    timingSafeEqual(auth, expected)
  );
}
