import { z } from "zod";

const mode = z.enum(["off", "suggest", "automatic"]);

const tag = z.strictObject({
  id: z.uuid(),
  name: z.string().trim().min(1).max(64),
  color: z.string().regex(/^#[0-9a-f]{6}$/i),
  criteria: z.string().trim().min(1).max(400),
  archived: z.boolean(),
  team: z.uuid().nullable(),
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
      report("Each tag needs a unique name and ID.");
    }
    if (teams.size !== policy.routes.length) {
      report("Each team can only have one remit.");
    }
    if (active.some((tag) => tag.team && !teams.has(tag.team))) {
      report("Choose an eligible team for each mapping.");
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
