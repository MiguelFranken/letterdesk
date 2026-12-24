import { z } from "zod";

export const summaryRequest = "Summarize this conversation.";
export const draftStream = "application/x-ndjson";
export const timelineStream = draftStream + "; timeline=1";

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

const activity = z.discriminatedUnion("activity", [
  z.object({ activity: z.literal("thinking") }),
  z.object({
    activity: z.literal("tool"),
    callId: z.string(),
    label: z.string().optional(),
    state: z.enum(["requested", "running", "completed", "failed"]),
  }),
]);

export type Step =
  | z.infer<typeof activity>
  | { activity: "text"; id: string; text: string }
  | { activity: "card" };

function updateActivity(steps: Array<Step>, step: z.infer<typeof activity>) {
  if (step.activity === "thinking") {
    if (steps.at(-1)?.activity !== "thinking") {
      steps.push(step);
    }

    return;
  }

  const index = steps.findIndex(
    (item) => item.activity === "tool" && item.callId === step.callId,
  );

  const previous = steps[index];
  if (previous?.activity === "tool") {
    steps[index] = { ...previous, state: step.state };
  } else if (step.label) {
    steps.push(step);
  }
}

type Result = z.infer<typeof result>;

export async function readDraft(
  response: Response,
  preview: (block: AgentBlock) => void,
  progress?: (steps: Array<Step>) => void,
  previousSteps: Array<Step> = [],
): Promise<Result> {
  if (!response.headers.get("content-type")?.includes(draftStream)) {
    return result.parse(await response.json());
  }

  if (!response.body) {
    throw Error("No response stream");
  }

  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const steps = previousSteps.slice();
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
          if (progress) {
            if (kind === "reply") {
              if (!steps.some((step) => step.activity === "card")) {
                steps.push({ activity: "card" });
              }
            } else if (content) {
              const index = steps.findIndex(
                (step) => step.activity === "text" && step.id === id,
              );

              steps[index < 0 ? steps.length : index] = {
                activity: "text",
                id,
                text: content,
              };
            }

            progress(steps.slice());
          }

          preview({ kind, text: content });
        } else {
          const update = activity.safeParse(payload);
          if (update.success) {
            updateActivity(steps, update.data);
            progress?.(steps.slice());
            continue;
          }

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
