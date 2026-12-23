import { ListItemNode, ListNode } from "@lexical/list";
import {
  $convertFromMarkdownString,
  $convertToMarkdownString,
  HEADING,
  QUOTE,
  UNORDERED_LIST,
  ORDERED_LIST,
  TEXT_FORMAT_TRANSFORMERS,
} from "@lexical/markdown";
import type { Transformer } from "@lexical/markdown";
import { HeadingNode, QuoteNode } from "@lexical/rich-text";

export const nodes = [HeadingNode, QuoteNode, ListNode, ListItemNode];
export const transformers: Array<Transformer> = [
  HEADING,
  QUOTE,
  UNORDERED_LIST,
  ORDERED_LIST,
  ...TEXT_FORMAT_TRANSFORMERS,
  // Markdown has no standard underline. Keep emphasis readable in the agent prompt.
  { type: "text-format", tag: "++", format: ["underline"] },
];

const options = { shouldPreserveNewLines: true };

export function $loadMarkdown(value: string) {
  $convertFromMarkdownString(value, transformers, undefined, options);
}

export function $saveMarkdown() {
  return $convertToMarkdownString(transformers, undefined, options);
}
