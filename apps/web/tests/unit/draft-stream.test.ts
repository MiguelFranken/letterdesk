import { test, expect } from "vitest";
import { draftStream, readDraft } from "@/lib/draft-stream";
function response(input: string) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of new TextEncoder().encode(input))
          controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    }),
    { headers: { "content-type": draftStream } },
  );
}
test("reads fragmented UTF-8 previews and keeps the final answer authoritative", async () => {
  const parts: string[] = [];
  expect(
    await readDraft(response('{"delta":"Über 🌙"}\n{"reply":"Done"}\n'), (s) =>
      parts.push(s),
    ),
  ).toEqual({ reply: "Done" });
  expect(parts).toEqual(["Über 🌙"]);
});
test("rejects incomplete or failed drafts", async () => {
  for (const data of ['{"delta":"partial"}\n', '{"error":true}\n'])
    await expect(readDraft(response(data), () => {})).rejects.toThrow(
      /Incomplete draft|Agent failed/,
    );
});
