"use client";

import {
  ListNode,
  INSERT_ORDERED_LIST_COMMAND,
  INSERT_UNORDERED_LIST_COMMAND,
  REMOVE_LIST_COMMAND,
} from "@lexical/list";
import { LexicalComposer } from "@lexical/react/LexicalComposer";
import { useLexicalComposerContext } from "@lexical/react/LexicalComposerContext";
import { ContentEditable } from "@lexical/react/LexicalContentEditable";
import { LexicalErrorBoundary } from "@lexical/react/LexicalErrorBoundary";
import { HistoryPlugin } from "@lexical/react/LexicalHistoryPlugin";
import { ListPlugin } from "@lexical/react/LexicalListPlugin";
import { MarkdownShortcutPlugin } from "@lexical/react/LexicalMarkdownShortcutPlugin";
import { OnChangePlugin } from "@lexical/react/LexicalOnChangePlugin";
import { RichTextPlugin } from "@lexical/react/LexicalRichTextPlugin";
import {
  $createHeadingNode,
  $createQuoteNode,
  $isHeadingNode,
} from "@lexical/rich-text";
import { $setBlocksType } from "@lexical/selection";
import { $getNearestNodeOfType } from "@lexical/utils";
import {
  $getSelection,
  $isRangeSelection,
  $createParagraphNode,
  FORMAT_TEXT_COMMAND,
} from "lexical";
import {
  Bold,
  Italic,
  Underline,
  Heading2,
  List,
  ListOrdered,
  TextQuote,
  CodeXml,
  Text,
} from "lucide-react";
import { Fragment, useEffect, useState } from "react";

import { Button } from "../../components/button";
import {
  nodes,
  transformers,
  $loadMarkdown,
  $saveMarkdown,
} from "../../lib/markdown";

const marks = [
  ["bold", Bold, "Bold"],
  ["italic", Italic, "Italic"],
  ["underline", Underline, "Underline"],
] as const;

const blocks = [
  ["h2", Heading2, "Heading"],
  ["bullet", List, "Bulleted list"],
  ["number", ListOrdered, "Numbered list"],
  ["quote", TextQuote, "Quote"],
] as const;

function Toolbar({ label }: { label: string }) {
  const [editor] = useLexicalComposerContext();
  const [active, setActive] = useState<Array<string>>([]);
  useEffect(
    () =>
      editor.registerUpdateListener(({ editorState }) =>
        editorState.read(() => {
          const selection = $getSelection();
          if (!$isRangeSelection(selection)) {
            return;
          }

          const node = selection.anchor.getNode();
          const block = node.getTopLevelElement();
          const list = $getNearestNodeOfType(node, ListNode);
          setActive([
            list?.getListType() ??
              ($isHeadingNode(block)
                ? block.getTag()
                : (block?.getType() ?? "")),
            ...marks.flatMap(([key]) =>
              selection.hasFormat(key) ? [key] : [],
            ),
          ]);
        }),
      ),
    [editor],
  );

  function toggle(key: (typeof blocks)[number][0]) {
    if (key === "bullet" || key === "number") {
      editor.dispatchCommand(
        active.includes(key)
          ? REMOVE_LIST_COMMAND
          : key === "number"
            ? INSERT_ORDERED_LIST_COMMAND
            : INSERT_UNORDERED_LIST_COMMAND,
        undefined,
      );

      return;
    }

    editor.update(() => {
      const selection = $getSelection();
      if ($isRangeSelection(selection)) {
        $setBlocksType(selection, () =>
          active.includes(key)
            ? $createParagraphNode()
            : key === "quote"
              ? $createQuoteNode()
              : $createHeadingNode("h2"),
        );
      }
    });
  }

  return (
    <div
      role="group"
      aria-label={label + " formatting"}
      className="flex flex-wrap items-center gap-y-0.5"
    >
      {[...marks, ...blocks].map(([key, Icon, title]) => (
        <Fragment key={key}>
          {key === "h2" && <span aria-hidden className="mx-1.5 h-4 border-l" />}
          <Button
            type="button"
            variant="ghost"
            size="icon"
            className="size-7 pointer-coarse:size-9 aria-pressed:bg-selected aria-pressed:text-foreground"
            aria-label={title}
            title={title}
            aria-pressed={active.includes(key)}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              const apply = () => {
                if (key === "bold" || key === "italic" || key === "underline") {
                  editor.dispatchCommand(FORMAT_TEXT_COMMAND, key);
                } else {
                  toggle(key);
                }
              };

              if (
                editor
                  .getEditorState()
                  .read(() => $isRangeSelection($getSelection()))
              ) {
                apply();
              } else {
                editor.focus(apply);
              }
            }}
          >
            <Icon />
          </Button>
        </Fragment>
      ))}
    </div>
  );
}

const area =
  "min-h-28 max-h-80 overflow-y-auto px-3 py-2.5 text-sm leading-6 wrap-anywhere outline-none";

export function MarkdownEditor({
  name,
  label,
  placeholder,
  defaultValue = "",
  maxLength,
  onChange,
}: {
  name: string;
  label: string;
  placeholder: string;
  defaultValue?: string;
  maxLength: number;
  onChange: (value: string) => void;
}) {
  const [value, setValue] = useState(defaultValue);
  const [source, setSource] = useState(false);
  const invalid = value.length > maxLength;

  function change(next: string) {
    setValue(next);
    onChange(next);
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-2">
        <label htmlFor={name} className="font-medium">
          {label}
        </label>
        <Button
          type="button"
          variant="ghost"
          aria-label={source ? "Edit rich text" : "Edit Markdown"}
          title={source ? "Edit rich text" : "Edit Markdown"}
          className="h-7 gap-1.5 px-2 text-xs"
          onClick={() => setSource(!source)}
        >
          {source ? (
            <>
              <Text />
              <span className="hidden sm:inline">Rich text</span>
            </>
          ) : (
            <>
              <CodeXml />
              <span className="hidden sm:inline">Markdown</span>
            </>
          )}
        </Button>
      </div>
      <input type="hidden" name={name} value={value} />
      <div
        className="overflow-hidden rounded-lg border border-input bg-background focus-within:border-ring aria-invalid:border-destructive"
        aria-invalid={invalid}
      >
        {source ? (
          <textarea
            id={name}
            aria-label={label}
            spellCheck={false}
            value={value}
            onChange={(e) => change(e.target.value)}
            placeholder={placeholder}
            className={area + " block min-h-38 w-full font-mono text-ui"}
          />
        ) : (
          <LexicalComposer
            initialConfig={{
              namespace: "letterdesk-" + name,
              nodes,
              onError(error) {
                throw error;
              },
              editorState: () => {
                $loadMarkdown(value);
              },
              theme: {
                text: {
                  bold: "font-bold",
                  italic: "italic",
                  underline: "underline",
                  strikethrough: "line-through",
                  underlineStrikethrough:
                    "[text-decoration-line:underline_line-through]",
                  code: "rounded bg-selected px-1 font-mono text-ui",
                },
                heading: {
                  h1: "text-lg font-semibold",
                  h2: "text-base font-semibold",
                  h3: "font-semibold",
                  h4: "font-semibold",
                  h5: "font-semibold",
                  h6: "font-semibold",
                },
                quote: "border-l-2 border-input pl-3 text-body",
                list: {
                  ul: "list-disc pl-6",
                  ol: "list-decimal pl-6",
                  nested: { listitem: "list-none" },
                },
              },
            }}
          >
            <div className="border-b bg-panel px-2 py-1.5">
              <Toolbar label={label} />
            </div>
            <div className="relative">
              <RichTextPlugin
                contentEditable={
                  <ContentEditable
                    id={name}
                    aria-label={label}
                    aria-invalid={invalid}
                    className={area}
                  />
                }
                placeholder={
                  value ? null : (
                    <div className="pointer-events-none absolute inset-x-3 top-2.5 text-sm leading-6 text-muted-foreground">
                      {placeholder}
                    </div>
                  )
                }
                ErrorBoundary={LexicalErrorBoundary}
              />
            </div>
            <HistoryPlugin />
            <ListPlugin />
            <MarkdownShortcutPlugin transformers={transformers} />
            <OnChangePlugin
              ignoreSelectionChange
              ignoreHistoryMergeTagChange={false}
              onChange={(state) => change(state.read($saveMarkdown))}
            />
          </LexicalComposer>
        )}
      </div>
      {invalid && (
        <p role="alert" className="mt-1 text-xs text-destructive">
          Remove {value.length - maxLength} characters to fit the{" "}
          {maxLength.toLocaleString("en")} character Markdown limit.
        </p>
      )}
    </div>
  );
}
