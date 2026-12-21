import { test, expect } from "vitest";
import {
  parseBlock,
  type AgentBlock,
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
      parts.push(s.text),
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
    kind: "reply",
    ready: true,
    reply: "Hello,\n\nSee you soon!",
  });
});
test("recognizes fragmented headers before the body, even after tool narration", async () => {
  const parts: AgentBlock[] = [];
  const events = [
    { partId: "intro", delta: "Looking up…" },
    ...["  [", "[rep", "ly]]", " \r", "\n", "H", "éllo 🌙"].map((delta) => ({
      partId: "answer",
      delta,
    })),
    { reply: "Canonical", ready: true },
  ];
  const final = await readDraft(
    response(events.map((e) => JSON.stringify(e) + "\n").join("")),
    (part) => parts.push(part),
  );
  expect(parts.map((p) => p.kind)).toEqual([
    "text",
    "pending",
    "pending",
    "reply",
    "reply",
    "reply",
    "reply",
    "reply",
  ]);
  expect(parts.slice(1).map((p) => p.text)).toEqual([
    "",
    "",
    "",
    "",
    "",
    "H",
    "Héllo 🌙",
  ]);
  expect(final).toEqual({ reply: "Canonical", ready: true });
});
test("unknown or inline markers stay plain text", () => {
  for (const text of [
    "Summary",
    "[[unknown]]\nHi",
    "[[reply]] inline",
    "Example: [[reply]]\nHi",
  ]) {
    expect(parseBlock(text)).toEqual({ kind: "text", text });
    expect(draftResult(text)).toEqual({ reply: text });
  }
});
test("a partial card cannot finalize on error or approval", async () => {
  const start = '{"delta":"[[reply]]\\nPartial"}\n';
  await expect(readDraft(response(start), () => {})).rejects.toThrow(
    "Incomplete draft",
  );
  const approval = { ticket: "test", prompts: ["Allow?"] };
  expect(
    await readDraft(
      response(start + JSON.stringify({ approval }) + "\n"),
      () => {},
    ),
  ).toEqual({ approval });
});
