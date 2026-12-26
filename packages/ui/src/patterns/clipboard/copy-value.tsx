import { CopyButton } from "./copy-button";
import type { CopyButtonProps } from "./copy-button";

export function CopyValue(
  props: Pick<
    CopyButtonProps,
    "value" | "label" | "copiedLabel" | "errorLabel"
  >,
) {
  return (
    <div
      data-slot="copy-value"
      className="flex min-w-0 items-center gap-2 rounded-md border bg-background py-1 pr-1 pl-3"
    >
      <code className="min-w-0 flex-1 text-meta wrap-anywhere select-all">
        {props.value}
      </code>
      <CopyButton {...props} showStatus />
    </div>
  );
}
