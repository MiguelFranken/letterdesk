import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";

import { Bubble, BubbleContent } from "@letterdesk/ui/components/bubble";
import { Message } from "@letterdesk/ui/components/message";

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
