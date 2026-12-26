import { readFileSync } from "node:fs";

import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { Button } from "@letterdesk/ui/components/button";
import { Skeleton } from "@letterdesk/ui/components/skeleton";
import { cn } from "@letterdesk/ui/lib/utils";

const typography = readFileSync(
  new URL("../src/styles/typography.css", import.meta.url),
  "utf8",
);

test("each type role overrides font size independently of color", () => {
  const roles = Array.from(
    typography.matchAll(/--text-([a-z]+):/g),
    (match) => match[1],
  );

  expect(roles).toContain("reading");

  for (const role of roles) {
    const size = "text-" + role;
    expect(cn("text-sm", size, "text-body")).toBe(size + " text-body");
    expect(cn("text-body", size, "text-base")).toBe("text-body text-base");
    expect(typography).toContain("--text-" + role + "--line-height:");
  }
});

test("emphasis and elevation coexist with font families and shadow colors", () => {
  expect(cn("font-medium font-heading font-sans")).toBe(
    "font-heading font-sans",
  );

  expect(cn("shadow-lg shadow-popover shadow-black")).toBe(
    "shadow-popover shadow-black",
  );
});

test("buttons keep their type size when their tone changes", () => {
  const html = renderToStaticMarkup(
    <Button variant="destructive">Remove</Button>,
  );

  expect(html).toContain("text-ui");
  expect(html).toContain("text-destructive");
  expect(html).not.toContain("hover:enabled:text-foreground");
});

test("skeletons are decorative and respect reduced motion", () => {
  const html = renderToStaticMarkup(
    <Skeleton className="size-8 rounded-full" />,
  );

  expect(html).toContain('aria-hidden="true"');
  expect(html).toContain("motion-safe:animate-pulse");
  expect(html).toContain("rounded-full");
  expect(html).not.toContain("rounded-md");
});
