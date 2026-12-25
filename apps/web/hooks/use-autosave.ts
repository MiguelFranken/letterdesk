"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
} from "react";
import { toast } from "sonner";

import { createAutosave } from "@/lib/settings/autosave";
import type { Snapshot, SettingsWrite } from "@/lib/settings/autosave";

export const SettingsScope = createContext("");

export function pendingWrites<T>() {
  return new Map<string, ReturnType<typeof createAutosave<T>>>();
}

export function useAutosave<T>(
  pending: ReturnType<typeof pendingWrites<T>>,
  id: string,
  initial: Snapshot<T>,
  write: SettingsWrite<T>,
  error: string,
) {
  const key = useContext(SettingsScope) + ":" + id;
  // A fast return to the same team or page must join its unfinished write.
  const [queue] = useState(() => {
    return (
      pending.get(key) ??
      createAutosave(
        initial,
        write,
        () => {
          toast.error(error, { id: key, duration: 6000 });
        },
        () => {
          pending.delete(key);
        },
      )
    );
  });

  const state = useSyncExternalStore(
    queue.subscribe,
    queue.snapshot,
    queue.snapshot,
  );

  const lastVersion = useRef(initial.version);
  useEffect(() => {
    if (initial.version !== lastVersion.current) {
      lastVersion.current = initial.version;
      queue.sync(initial);
    }
  }, [queue, initial]);

  useEffect(() => {
    window.addEventListener("pagehide", queue.flush);

    return () => {
      window.removeEventListener("pagehide", queue.flush);
      queue.flush();
    };
  }, [queue]);

  function update(value: T, delay = 0) {
    pending.set(key, queue);
    queue.update(value, delay);
  }

  return { ...state, update };
}
