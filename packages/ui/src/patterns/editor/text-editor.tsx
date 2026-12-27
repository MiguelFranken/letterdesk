"use client";

import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { PlainTextPlugin } from "@lexical/react/LexicalPlainTextPlugin";
import { $createParagraphNode, $createTextNode, $getRoot } from "lexical";

// Use the same editor engine as Markdown, with plain paste and no formatting shortcuts.
export function TextEditor({
  label,
  initialValue,
  onChange,
}: {
  label: string;
  initialValue: string;
  onChange: (value: string) => void;
}) {
  return (
    <LexicalComposer
      initialConfig={{
        namespace: "letterdesk-text",
        onError(error) {
          throw error;
        },
        editorState() {
          const paragraph = $createParagraphNode();
          paragraph.append($createTextNode(initialValue));
          $getRoot().append(paragraph);
        },
      }}
    >
      <PlainTextPlugin
        contentEditable={
          <ContentEditable
            aria-label={label}
            aria-multiline
            className="min-h-24 max-h-60 overflow-y-auto rounded-md border border-input bg-elevated px-3 py-2 text-base text-foreground outline-none focus:border-ring focus:ring-1 focus:ring-ring md:text-ui"
          />
        }
        ErrorBoundary={LexicalErrorBoundary}
      />
      <HistoryPlugin />
      <OnChangePlugin
        ignoreSelectionChange
        ignoreHistoryMergeTagChange={false}
        onChange={(state) =>
          onChange(state.read(() => $getRoot().getTextContent()))
        }
      />
    </LexicalComposer>
  );
}
