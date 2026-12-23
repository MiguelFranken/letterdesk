import { z } from "zod";

export const draftStream = "application/x-ndjson";

const result = z.union([
  z.object({
    reply: z.string(),
    kind: z.literal("reply").optional(),
    ready: z.boolean().optional(),
    approval: z.never().optional(),
  }),
  z.object({
    approval: z.object({ ticket: z.string(), prompts: z.array(z.string()) }),
    reply: z.never().optional(),
  }),
]);

const delta = z.object({
  delta: z.string(),
  kind: z.string().optional(),
  partId: z.string().optional(),
  reset: z.boolean().optional(),
});

type Result = z.infer<typeof result>;

export async function readDraft(
  response: Response,
  preview: (block: AgentBlock) => void,
): Promise<Result> {
  if (!response.headers.get("content-type")?.includes(draftStream)) {
    return result.parse(await response.json());
  }

  if (!response.body) {
    throw Error("No response stream");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const parts = new Map<string, string>();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) {
        throw Error("Incomplete draft");
      }

      buffer += value;
      let boundary;
      while ((boundary = buffer.indexOf("\n")) !== -1) {
        const payload: unknown = JSON.parse(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 1);
        const chunk = delta.safeParse(payload);
        if (chunk.success) {
          const event = chunk.data;
          // Narration before tool calls and the actual response are separate Eve parts.
          const kind = event.kind === "reply" ? "reply" : "text";
          const id = kind + ":" + (event.partId ?? "default");
          const content =
            (event.reset ? "" : (parts.get(id) ?? "")) + event.delta;

          parts.set(id, content);
          preview({ kind, text: content });
        } else {
          const final = result.safeParse(payload);
          if (final.success) {
            return final.data;
          }

          throw Error("Agent failed");
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

type ComponentKind = "reply";
export type AgentBlock = {
  kind: "pending" | "text" | ComponentKind;
  text: string;
};
