"use client";

import { Dialog as Primitive } from "@base-ui/react/dialog";

import { cn } from "../lib/utils";

export const Dialog = Primitive.Root;
export const DialogTitle = Primitive.Title;
export const DialogClose = Primitive.Close;

export function DialogContent({ className, ...props }: Primitive.Popup.Props) {
  return (
    <Primitive.Portal>
      <Primitive.Backdrop
        data-slot="dialog-overlay"
        className="fixed inset-0 z-50 bg-overlay motion-safe:transition-opacity data-starting-style:opacity-0 data-ending-style:opacity-0"
      />
      <Primitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 bg-background shadow-dialog outline-none motion-safe:transition-[opacity,scale] motion-safe:ease-enter data-starting-style:scale-[.985] data-starting-style:opacity-0 data-ending-style:opacity-0",
          className,
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}
