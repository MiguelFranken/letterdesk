"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useRef,
  useSyncExternalStore,
} from "react";

import { createAutosave } from "./autosave";
import type { Snapshot, SettingsWrite } from "./autosave";

export const SettingsScope = createContext("");

export function pendingWrites<T>() {
  return new Map<string, ReturnType<typeof createAutosave<T>>>();
}

const failureEvent = "letterdesk:settings-error";

export function SettingsErrors() {
  const [message, setMessage] = useState("");
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;

    function show(event: Event) {
      if (!("detail" in event) || typeof event.detail !== "string") {
        return;
      }

      setMessage(event.detail);
      clearTimeout(timer);
      timer = setTimeout(() => setMessage(""), 6000);
    }

    window.addEventListener(failureEvent, show);

    return () => {
      clearTimeout(timer);
      window.removeEventListener(failureEvent, show);
    };
  }, []);

  if (!message) {
    return null;
  }

  return (
    <div
      role="alert"
      className="fixed top-4 right-4 z-[100] max-w-[min(22rem,90vw)] rounded-xl border border-destructive/50 bg-panel p-4 text-ui shadow-lg"
    >
      {message}
    </div>
  );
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
          window.dispatchEvent(
            new CustomEvent(failureEvent, { detail: error }),
          );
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
