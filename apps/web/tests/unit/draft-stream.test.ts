import { test, expect } from "vitest";
import {
  draftPreview,
  draftResult,
  draftStream,
  readDraft,
} from "@/lib/draft-stream";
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
test("only complete customer replies become editable and sendable", () => {
  for (const text of [
    "Summary",
    "Example: [[reply]]\nHi",
    "[[reply]]",
    "[[reply]]\n" + "x".repeat(30001),
  ]) {
    expect(draftResult(text)).not.toHaveProperty("ready");
  }
  expect(draftResult(" [[reply]]\r\nHello,\n\nSee you soon! ")).toEqual({
    ready: true,
    reply: "Hello,\n\nSee you soon!",
  });
  expect(draftPreview("[[rep")).toBe("");
  expect(draftPreview("[[reply]]\nHello")).toBe("Hello");
  expect(draftPreview("Summary")).toBe("Summary");
});
