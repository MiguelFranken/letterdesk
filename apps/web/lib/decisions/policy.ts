import { z } from "zod";

const mode = z.enum(["off", "suggest", "automatic"]);

// Strip obsolete per-tag team IDs when older settings are saved.
const tag = z.object({
  id: z.uuid(),
  name: z.string().trim().min(1).max(64),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  criteria: z.string().trim().min(1).max(400),
  archived: z.boolean(),
});

export const policySchema = z
  .strictObject({
    topic: mode,
    priority: mode,
    team: mode,
    settle: mode,
    zone: z
      .string()
      .max(80)
      .refine((v) => {
        try {
          new Intl.DateTimeFormat("en", { timeZone: v });
          return true;
        } catch {
          return false;
        }
      }),
    tags: z.array(tag).max(100),
    routes: z
      .array(
        z.strictObject({
          id: z.uuid(),
          remit: z.string().trim().min(1).max(300),
        }),
      )
      .max(32),
  })
  .superRefine((policy, context) => {
    const active = policy.tags.filter((tag) => !tag.archived);
    const names = active.map((tag) => tag.name.normalize("NFKC").toLowerCase());
    const tagIds = policy.tags.map((tag) => tag.id);
    const teams = new Set(policy.routes.map((route) => route.id));

    function report(message: string) {
      context.addIssue({ code: "custom", message });
    }

    if (
      new Set(names).size !== names.length ||
      new Set(tagIds).size !== tagIds.length
    ) {
      report("Give each tag a different name.");
    }
    if (teams.size !== policy.routes.length) {
      report("Choose each team only once.");
    }
    if (JSON.stringify([active, policy.routes]).length > 14_000) {
      report("Shorten the tag or team descriptions.");
    }
  });

export type Policy = z.infer<typeof policySchema>;

export const defaults: Policy = {
  topic: "off",
  priority: "off",
  team: "off",
  settle: "automatic",
  zone: "UTC",
  tags: [],
  routes: [],
};
