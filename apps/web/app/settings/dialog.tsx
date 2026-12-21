"use client";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@letterdesk/ui/components/dialog";
import { X } from "lucide-react";
import { useRouter } from "next/navigation";

export default function SettingsDialog({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Let a native child dialog handle its own Escape or backdrop click.
        if (!open && !document.querySelector("dialog:modal"))
          router.replace("/", { scroll: false });
      }}
    >
      <DialogContent className="flex h-dvh w-full flex-col overflow-hidden md:h-[min(84dvh,48rem)] md:w-[min(92vw,68rem)] md:flex-row md:rounded-xl md:border md:border-input">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        {children}
        <DialogClose
          aria-label="Close settings"
          className="absolute top-3 right-3 rounded-md p-2 text-muted-foreground hover:bg-selected hover:text-foreground"
        >
          <X size={18} />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
