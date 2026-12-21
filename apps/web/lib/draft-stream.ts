export const draftStream = "application/x-ndjson";
type Result =
  | { reply: string; approval?: never }
  | { approval: { ticket: string; prompts: string[] }; reply?: never };
export async function readDraft(
  response: Response,
  append: (text: string) => void,
): Promise<Result> {
  if (!response.headers.get("content-type")?.includes(draftStream))
    return response.json();
  if (!response.body) throw Error("No response stream");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw Error("Incomplete draft");
      buffer += value;
      let boundary;
      while ((boundary = buffer.indexOf("\n")) !== -1) {
        const event = JSON.parse(buffer.slice(0, boundary));
        buffer = buffer.slice(boundary + 1);
        if (typeof event.delta === "string") append(event.delta);
        else if (event.approval || typeof event.reply === "string")
          return event;
        else throw Error("Agent failed");
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
  }
}
