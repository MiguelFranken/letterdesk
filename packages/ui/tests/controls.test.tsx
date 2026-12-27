import { Mail } from "lucide-react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { Avatar, initials } from "@letterdesk/ui/components/avatar";
import { Bubble as OriginalBubble } from "@letterdesk/ui/components/bubble";
import { IconButton } from "@letterdesk/ui/components/icon-button";
import { Timestamp } from "@letterdesk/ui/components/timestamp";
import { CopyValue } from "@letterdesk/ui/patterns/clipboard/copy-value";
import { Bubble } from "@letterdesk/ui/patterns/conversation/bubble";
import { TextEditor } from "@letterdesk/ui/patterns/editor/text-editor";

test("text editor exposes a multiline textbox without formatting controls", () => {
  const html = renderToStaticMarkup(
    <TextEditor label="Signature" initialValue="" onChange={() => {}} />,
  );

  expect(html).toContain('aria-label="Signature"');
  expect(html).toContain('aria-multiline="true"');
  expect(html).not.toContain("<button");
});

test("icon actions are labelled non-submit buttons", () => {
  const html = renderToStaticMarkup(<IconButton icon={Mail} label="Open" />);
  expect(html).toContain('aria-label="Open"');
  expect(html).toContain('type="button"');
});

test("avatars support labelled images and decorative initials", () => {
  expect(initials("  Ada  Lovelace ")).toBe("AL");
  expect(renderToStaticMarkup(<Avatar>AL</Avatar>)).toContain(
    'aria-hidden="true"',
  );

  expect(renderToStaticMarkup(<Avatar label="Ada">A</Avatar>)).toContain(
    'role="img"',
  );
});

test("copyable values escape markup and announce feedback", () => {
  const html = renderToStaticMarkup(
    <CopyValue value="<text>" label="Copy link" />,
  );

  expect(html).toContain("&lt;text&gt;");
  expect(html).toContain('role="status"');
  expect(html).toContain('aria-label="Copy link"');
});

test("timestamps preserve machine-readable dates and UTC", () => {
  const value = "2026-01-02T03:04:00Z";
  const html = renderToStaticMarkup(<Timestamp value={value} extended />);
  expect(html).toContain(value);
  expect(html).toContain("03:04 UTC");
});

test("existing component subpaths still export the same primitives", () => {
  expect(OriginalBubble).toBe(Bubble);
});
