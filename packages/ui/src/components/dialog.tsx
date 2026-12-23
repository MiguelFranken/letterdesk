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
        className="fixed inset-0 z-50 bg-black/55 transition-opacity duration-150 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"
      />
      <Primitive.Popup
        data-slot="dialog-content"
        className={cn(
          "fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2 bg-background shadow-2xl outline-none transition-[opacity,scale] duration-150 ease-out data-starting-style:scale-[.985] data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none",
          className,
        )}
        {...props}
      />
    </Primitive.Portal>
  );
}
