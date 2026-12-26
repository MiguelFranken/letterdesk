import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test, vi } from "vitest";

import { DecisionBadges } from "@/components/conversation/thread-decisions";
import type { Catalog, Metadata } from "@/lib/decisions/types";

vi.mock("@/actions/decisions", () => ({
  editDecision: vi.fn<() => Promise<boolean>>(),
}));

function render(data?: Metadata, pending = false) {
  const catalog: Catalog = {
    tags: [
      { id: "cards", name: "Gift cards", color: "#0891b2", archived: false },
    ],
    records: data ? { thread: { version: "1", data } } : {},
  };

  return renderToStaticMarkup(
    createElement(DecisionBadges, { catalog, thread: "thread", pending }),
  );
}

test("only pending decisions reserve a badge row before metadata arrives", () => {
  expect(render()).toBe("");
  const loading = render(undefined, true);
  expect(loading).toContain('aria-hidden="true"');
  expect(loading).toContain("min-h-5");
  expect(loading).toContain("motion-safe:animate-pulse");

  const ready = render({ priority: { value: "high", by: "ai" } }, true);
  expect(ready).toContain("High priority");
  expect(ready).not.toContain("animate-pulse");
});

test("a category uses its color for both the fill and border", () => {
  const html = render({ topic: { value: "cards", by: "ai" } });
  expect(html).toContain("Gift cards");
  expect(html).toContain("background-color:#0891b2");
  expect(html).toContain("border-color:#0891b2");
  expect(html).not.toContain("<svg");
});

test("cleared and unset priorities take up no space", () => {
  expect(render({})).toBe("");
  expect(render({ priority: { value: null, by: "manual" } })).toBe("");
});

test.each([
  ["low", "Low", 1],
  ["normal", "Medium", 2],
  ["high", "High", 3],
  ["urgent", "Urgent", 0],
] as const)("renders an accessible %s icon", (value, label, bars) => {
  const html = render({ priority: { value, by: "ai" } });
  expect(html).toContain(`aria-label="${label} priority"`);
  expect(html.match(/opacity="1"/g) ?? []).toHaveLength(bars);
  expect(html.replace(/<svg.*<\/svg>/, "")).not.toContain(label);
});
