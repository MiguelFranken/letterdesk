import { test, expect, vi } from "vitest";

import { draftStream, readDraft } from "@/lib/agent/stream";
import type { AgentBlock, Step } from "@/lib/agent/stream";
import { AgentUiStream } from "@/lib/agent/ui-stream";

function response(input: string) {
  return new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of new TextEncoder().encode(input)) {
          controller.enqueue(Uint8Array.of(byte));
        }

        controller.close();
      },
    }),
    { headers: { "content-type": draftStream } },
  );
}

test("reads fragmented UTF-8 previews and keeps the final answer authoritative", async () => {
  const parts: Array<string> = [];
  expect(
    await readDraft(response('{"delta":"Über 🌙"}\n{"reply":"Done"}\n'), (s) =>
      parts.push(s.text),
    ),
  ).toEqual({ reply: "Done" });

  expect(parts).toEqual(["Über 🌙"]);
});

test("rejects incomplete or failed drafts", async () => {
  for (const data of ['{"delta":"partial"}\n', '{"error":true}\n']) {
    await expect(readDraft(response(data), () => {})).rejects.toThrow(
      /Incomplete draft|Agent failed/,
    );
  }
});

test("stream only registered UI arguments and validate them before use", async () => {
  const ui = new AgentUiStream();
  expect(
    await ui.append({ callId: "other", name: "lookup", delta: "private" }),
  ).toBeUndefined();

  const patches = [];
  const input = { type: "Reply", props: { text: 'Hello "World"\n🌙' } };
  for (const [index, delta] of Array.from(JSON.stringify(input)).entries()) {
    const patch = await ui.append({
      callId: "a",
      name: index === 0 ? "render_ui" : undefined,
      delta,
    });

    if (patch) {
      patches.push(patch);
    }
  }

  expect(patches[0]).toMatchObject({ kind: "reply", delta: "" });
  const events = [
    { partId: "intro", delta: "Looking up…" },
    ...patches,
    { reply: "Canonical", ready: true },
  ];

  const parts: Array<AgentBlock> = [];
  const final = await readDraft(
    response(events.map((e) => JSON.stringify(e) + "\n").join("")),
    (part) => parts.push(part),
  );

  expect(parts[0]).toEqual({ kind: "text", text: "Looking up…" });
  expect(parts.slice(1).every((p) => p.kind === "reply")).toBe(true);
  expect(parts.at(-1)?.text).toBe(input.props.text);
  expect(final.reply).toBe("Canonical");
  ui.requested("a", input);
  expect(ui.result).toBeUndefined();
  ui.settle("a", true);
  expect(ui.result).toEqual(input);
});

test("reject unknown components, invalid props and unsuccessful calls", () => {
  const ui = new AgentUiStream();
  for (const input of [
    { type: "Other", props: { text: "Hello" } },
    ...["", "x".repeat(30_001), 42].map((text) => ({
      type: "Reply",
      props: { text },
    })),
    { type: "Reply", props: { text: "Hi", recipient: "other" } },
  ]) {
    expect(ui.requested("bad", input)).toBeUndefined();
    ui.settle("bad", true);
    expect(ui.result).toBeUndefined();
  }

  ui.requested("failed", { type: "Reply", props: { text: "Hi" } });
  ui.settle("failed", false);
  expect(ui.result).toBeUndefined();
});

test("a partial card cannot finalize on error or approval", async () => {
  const start = '{"kind":"reply","delta":"Partial"}\n';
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

test("rejects malformed or ambiguous final draft messages", async () => {
  for (const payload of [
    { approval: { ticket: "test", prompts: [false] } },
    { reply: "Draft", approval: { ticket: "test", prompts: [] } },
    { reply: 42 },
  ]) {
    const streamed = response(JSON.stringify(payload) + "\n");
    await expect(readDraft(streamed, () => {})).rejects.toThrow("Agent failed");
    await expect(readDraft(Response.json(payload), () => {})).rejects.toThrow(
      /invalid/i,
    );
  }
});

test("keeps narration and concurrent tools in order across fragmented updates", async () => {
  const events = [
    { activity: "thinking" },
    { delta: "Let", partId: "intro" },
    { delta: " me check.", partId: "intro" },
    { activity: "thinking" },
    {
      activity: "tool",
      callId: "a",
      label: "MCP · search",
      state: "requested",
    },
    { activity: "tool", callId: "b", label: "MCP · list", state: "requested" },
    { activity: "tool", callId: "b", state: "failed" },
    { activity: "tool", callId: "a", state: "completed" },
    { delta: "Done", partId: "answer" },
    { reply: "Done" },
  ];

  const progress = vi.fn<(steps: Array<Step>) => void>();
  await readDraft(
    response(events.map((event) => JSON.stringify(event) + "\n").join("")),
    () => {},
    progress,
  );

  expect(progress).toHaveBeenLastCalledWith([
    { activity: "thinking" },
    { activity: "text", id: "text:intro", text: "Let me check." },
    { activity: "thinking" },
    {
      activity: "tool",
      callId: "a",
      label: "MCP · search",
      state: "completed",
    },
    { activity: "tool", callId: "b", label: "MCP · list", state: "failed" },
    { activity: "text", id: "text:answer", text: "Done" },
  ]);
});
