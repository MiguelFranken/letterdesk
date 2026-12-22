import { z } from "zod";

const mode = z.enum(["off", "suggest", "automatic"]);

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
  })
  .superRefine((policy, context) => {
    const active = policy.tags.filter((tag) => !tag.archived);
    const names = active.map((tag) => tag.name.normalize("NFKC").toLowerCase());
    const tagIds = policy.tags.map((tag) => tag.id);

    function report(message: string) {
      context.addIssue({ code: "custom", message });
    }

    if (
      new Set(names).size !== names.length ||
      new Set(tagIds).size !== tagIds.length
    ) {
      report("Give each tag a different name.");
    }
    if (JSON.stringify(active).length > 14_000) {
      report("Shorten the tag descriptions.");
    }
  });

export type Policy = z.infer<typeof policySchema>;

export const defaults: Policy = {
  topic: "off",
  priority: "off",
  settle: "automatic",
  zone: "UTC",
  tags: [],
};
