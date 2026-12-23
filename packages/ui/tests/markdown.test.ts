import { createEditor, $getRoot } from "lexical";
import { expect, it } from "vitest";

import { nodes, $loadMarkdown, $saveMarkdown } from "../src/lib/markdown";

function roundTrip(value: string) {
  const editor = createEditor({
    nodes,
    onError(error) {
      throw error;
    },
  });

  editor.update(
    () => {
      $loadMarkdown(value);
    },
    { discrete: true },
  );

  return editor.getEditorState().read(() => ({
    markdown: $saveMarkdown(),
    underlined: $getRoot()
      .getAllTextNodes()
      .filter((node) => node.hasFormat("underline"))
      .map((node) => node.getTextContent()),
  }));
}

it.each([
  "",
  "First line\nSecond line\n\nAnother paragraph",
  "## Pickup\n- **Wednesday**\n- Bring your *receipt*.",
  "1. Say hello\n2. Sign as Jamie",
  "> Thanks for asking!\n\n> See you soon.",
])("keeps instructions stable across editing sessions (%s)", (value) => {
  expect(roundTrip(value).markdown).toBe(value);
});

it("retains combined emphasis without interpreting C++ as underline", () => {
  const value = "**++Always++** ask about C++ and C++.";
  expect(roundTrip(value)).toEqual({ markdown: value, underlined: ["Always"] });
});
