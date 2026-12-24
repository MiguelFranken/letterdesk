import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";

import { Timeline } from "@/components/agent/timeline";
import { History } from "@/components/conversation/history";
import { samples } from "@/lib/inbox/samples";
import { Bubble, BubbleContent } from "@letterdesk/ui/components/bubble";
import { Message } from "@letterdesk/ui/components/message";

vi.mock("@/app/actions/review-actions", () => ({}));

it.each(["start", "end"] as const)(
  "renders %s-aligned messages through the UI package",
  (align) => {
    const html = renderToStaticMarkup(
      createElement(
        Message,
        { align },
        createElement(
          Bubble,
          { variant: align === "end" ? "outgoing" : "secondary" },
          createElement(BubbleContent, null, "A <message>"),
        ),
      ),
    );

    expect(html).toContain(`data-align="${align}"`);
    expect(html).toContain('data-slot="bubble-content"');
    expect(html).toContain("A &lt;message&gt;");
  },
);

it("places further thinking below narration and the final reply after the tool", () => {
  const html = renderToStaticMarkup(
    createElement(
      Timeline,
      {
        answer: "The result",
        card: false,
        streaming: false,
        steps: [
          { activity: "thinking" },
          { activity: "text", id: "intro", text: "Checking now" },
          { activity: "thinking" },
          {
            activity: "tool",
            label: "MCP · lookup",
            callId: "a",
            state: "completed",
          },
          { activity: "text", id: "answer", text: "The result" },
        ],
      },
      createElement("p", null, "The result"),
    ),
  );

  expect(html).toMatch(
    /Thought.*Checking now.*Thought.*MCP · lookup.*Completed.*The result/s,
  );

  expect(html.match(/The result/g)).toHaveLength(1);
});

it("limits the initial history to the last screen for a large thread", () => {
  const thread = Array.from({ length: 3000 }, (_, index) => ({
    ...samples[0],
    id: String(index),
    body: "Message #" + index,
  }));

  const html = renderToStaticMarkup(
    createElement(History, {
      current: thread[0],
      thread,
      notes: [],
      attachDraft: () => {},
      canSend: true,
    }),
  );

  expect(html).toContain("Message #0");
  expect(html).not.toContain("Message #2999");
  expect(html.match(/<article/g)?.length).toBeLessThan(30);
});
