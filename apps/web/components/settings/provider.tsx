"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { SettingsContext } from "@/hooks/use-settings";
import type { SettingsClient } from "@/lib/api/settings";
import type { Destination } from "@/lib/settings/pages";
import { consumeReturn } from "@/lib/settings/return";

import SettingsDialog from "./dialog";
import { panels } from "./panels";

export function SettingsProvider({
  owner,
  client,
  returnCookie,
  children,
}: {
  owner: boolean;
  client: SettingsClient;
  returnCookie: string;
  children: React.ReactNode;
}) {
  const [target, setTarget] = useState<Destination | null>(null);

  const trigger = useRef<HTMLElement | null>(null);
  const open = useCallback((destination: Destination) => {
    const active = document.querySelector<HTMLElement>(":focus");
    if (active && !active.closest('[role="dialog"]')) {
      trigger.current = active;
    }

    // Start the panel chunk alongside the dialog and its session query.
    // React.lazy handles a failed import through the panel error boundary.
    void panels[destination.section]().catch(() => {});
    setTarget(destination);
  }, []);

  function close() {
    setTarget(null);
    const previous = trigger.current;
    trigger.current = null;
    requestAnimationFrame(() => previous?.focus({ preventScroll: true }));
  }

  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const destination = consumeReturn(returnCookie);
      if (destination) {
        open(destination);
      }
    });

    return () => cancelAnimationFrame(frame);
  }, [open, returnCookie]);

  return (
    <SettingsContext value={open}>
      {children}
      {target && (
        <SettingsDialog
          client={client}
          target={target}
          owner={owner}
          close={close}
        />
      )}
    </SettingsContext>
  );
}
