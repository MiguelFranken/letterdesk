"use client";

import { X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useSyncExternalStore } from "react";

import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@letterdesk/ui/components/dialog";

const subscribe = () => () => {};
const panel =
  "flex h-dvh w-full flex-col overflow-hidden md:h-[min(84dvh,48rem)] md:w-[min(92vw,68rem)] md:flex-row md:rounded-xl md:border md:border-input";

export default function SettingsDialog({
  children,
}: {
  children: React.ReactNode;
}) {
  const router = useRouter();
  // Base UI portals only mount in the browser. Keep the streamed slot visible
  // on direct loads until hydration hands focus management to the dialog.
  const hydrated = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  );

  if (!hydrated) {
    return (
      <div
        inert
        className="fixed inset-0 z-50 grid place-items-center bg-black/55"
      >
        <div className={panel + " bg-background shadow-2xl"}>{children}</div>
      </div>
    );
  }

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        // Let a native child dialog handle its own Escape or backdrop click.
        if (!open && !document.querySelector("dialog:modal")) {
          router.replace("/inbox", { scroll: false });
        }
      }}
    >
      <DialogContent className={panel}>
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
