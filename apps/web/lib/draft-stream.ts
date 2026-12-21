export const draftStream = "application/x-ndjson";
type Result =
  | { reply: string; kind?: ComponentKind; ready?: boolean; approval?: never }
  | { approval: { ticket: string; prompts: string[] }; reply?: never };
export async function readDraft(
  response: Response,
  preview: (block: AgentBlock) => void,
): Promise<Result> {
  if (!response.headers.get("content-type")?.includes(draftStream))
    return response.json();
  if (!response.body) throw Error("No response stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  const parts = new Map<string, string>();
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("Incomplete draft");
      buffer += value;
      let boundary;
      while ((boundary = buffer.indexOf("\n")) !== -1) {
        const event = JSON.parse(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 1);
        if (typeof event.delta === "string") {
          // Narration before tool calls and the actual response are separate Eve parts.
          const id = event.partId ?? "default";
          const content = (parts.get(id) ?? "") + event.delta;
          parts.set(id, content);
          preview(parseBlock(content));
        } else if (event.approval || typeof event.reply === "string")
          return event;
        else throw Error("Agent failed");
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}

// Only registered headers can select a component. Content is always inert text.
const headers = [
  { marker: "[[reply]]", kind: "reply", maxLength: 30000 },
] as const;
type ComponentKind = (typeof headers)[number]["kind"];
export type AgentBlock = {
  kind: "pending" | "text" | ComponentKind;
  text: string;
};

// A header may span multiple deltas, including a split CRLF. Never render
// ambiguous prefixes or let partial data grant actions to a component.
export function parseBlock(input: string): AgentBlock {
  const value = input.trimStart();
  for (const { marker, kind } of headers) {
    if (value.startsWith(marker)) {
      const rest = value.slice(marker.length);
      if (/^[ \t]*\r?$/.test(rest)) return { kind, text: "" };
      if (/^[ \t]*\r?\n/.test(rest)) return { kind, text: rest.trimStart() };
    }
    if (marker.startsWith(value)) return { kind: "pending", text: "" };
  }
  return { kind: "text", text: input };
}

export function draftResult(text: string) {
  const value = text.trim();
  const block = parseBlock(value);
  const component = headers.find((entry) => entry.kind === block.kind);
  if (!component || !block.text) return { reply: value };
  if (block.text.length > component.maxLength) return { reply: block.text };
  // Keep the old ready flag for open tabs from before typed blocks shipped.
  return {
    reply: block.text,
    kind: component.kind,
    ready: component.kind === "reply",
  };
}
