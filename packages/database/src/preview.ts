import { z } from "zod";

export const project = "winter-water-55783147";
export const parent = "br-jolly-lab-bhlj2kfs";
const lifetime = 24 * 60 * 60 * 1000;

// Identify the branch independently of expiry. If creation returns a missing
// or invalid TTL, the caller still needs its verified identity for cleanup.
export const preview = z.object({
  id: z
    .string()
    .regex(/^br-[a-z0-9-]+$/)
    .refine((id) => id !== parent),
  name: z.string().regex(/^preview-pr-[1-9]\d*$/),
  project_id: z.literal(project),
  // Schema-only branches can be detached roots after the copy completes.
  parent_id: z.literal(parent).nullish(),
  created_at: z.string().nullish(),
  init_source: z.literal("parent-schema"),
  default: z.literal(false),
  expires_at: z.string().nullish(),
});

export function previewExpiry(now = Date.now()) {
  // Neon accepts seconds. Round down so a branch never gets extra time.
  const expiry = new Date(now + lifetime);
  expiry.setUTCMilliseconds(0);

  return expiry.toISOString();
}

export function validateExpiry(
  branch: z.infer<typeof preview>,
  now = Date.now(),
) {
  const created = Date.parse(branch.created_at ?? "");
  const expires = Date.parse(branch.expires_at ?? "");
  const latest = Math.min(now, created) + lifetime;

  if (
    !Number.isFinite(latest) ||
    !Number.isFinite(expires) ||
    expires <= now ||
    expires <= created ||
    expires > latest
  ) {
    throw Error("Invalid Neon preview expiry");
  }
}
