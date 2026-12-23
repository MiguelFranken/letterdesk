import { parsePartialJson } from "ai";
import { z } from "zod";

import { uiInput } from "@/agent/lib/ui-catalog";

const partial = z.object({
  type: z.literal("Reply").optional(),
  props: z.object({ text: z.string().max(30_000).optional() }).optional(),
});

// Keep raw tool arguments server-side. Only emit the known component's text,
// and only trust validated input once Eve reports successful execution.
export class AgentUiStream {
  private calls = new Map<
    string,
    { raw: string; shown: string; input?: z.infer<typeof uiInput> }
  >();
  result?: z.infer<typeof uiInput>;

  async append({
    callId,
    name,
    delta,
  }: {
    callId: string;
    name?: string;
    delta: string;
  }) {
    if (name === "render_ui" && !this.calls.has(callId)) {
      this.calls.set(callId, { raw: "", shown: "" });
    }

    const call = this.calls.get(callId);
    if (!call || (name && name !== "render_ui")) {
      return;
    }

    call.raw += delta;
    const parsed = partial.safeParse((await parsePartialJson(call.raw)).value);
    if (!parsed.success || parsed.data.type !== "Reply") {
      return;
    }

    const text = parsed.data.props?.text ?? "";
    const reset = !text.startsWith(call.shown);
    const change = reset ? text : text.slice(call.shown.length);
    call.shown = text;

    return { partId: callId, kind: "reply", delta: change, reset };
  }

  requested(id: string, input: unknown) {
    const parsed = uiInput.safeParse(input);
    if (!parsed.success) {
      this.calls.delete(id);

      return;
    }

    const call = this.calls.get(id);
    this.calls.set(id, {
      raw: "",
      shown: parsed.data.props.text,
      input: parsed.data,
    });

    if (call?.shown !== parsed.data.props.text) {
      return {
        partId: id,
        kind: "reply",
        delta: parsed.data.props.text,
        reset: true,
      };
    }
  }

  settle(id: string, success: boolean) {
    const call = this.calls.get(id);
    this.calls.delete(id);
    if (success && call?.input) {
      this.result = call.input;
    }
  }
}
