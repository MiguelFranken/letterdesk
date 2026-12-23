// Adapted from Vercel AI Elements Confirmation for Eve's pending requests.
// Copyright 2023 Vercel, Inc. Licensed under Apache-2.0.
// https://github.com/vercel/ai-elements/blob/main/packages/elements/src/confirmation.tsx
import type { ComponentProps } from "react";

import { cn } from "@letterdesk/ui/lib/utils";

import { Button } from "../../components/button";

export function Confirmation({
  className,
  ...props
}: ComponentProps<"section">) {
  return (
    <section
      aria-label="Tool approval"
      className={cn(
        "flex flex-wrap items-center gap-3 rounded-xl border bg-panel p-3",
        className,
      )}
      {...props}
    />
  );
}

export function ConfirmationRequest({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn(
        "min-w-0 flex-[1_1_12rem] space-y-2 text-ui wrap-anywhere",
        className,
      )}
      {...props}
    />
  );
}

export function ConfirmationActions({
  className,
  ...props
}: ComponentProps<"div">) {
  return (
    <div
      className={cn("ml-auto flex items-center justify-end gap-2", className)}
      {...props}
    />
  );
}

export function ConfirmationAction({
  className,
  ...props
}: ComponentProps<typeof Button>) {
  return <Button className={className} type="button" {...props} />;
}
