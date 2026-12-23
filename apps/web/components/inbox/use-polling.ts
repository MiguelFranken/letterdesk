"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, useRef } from "react";

const idleMs = 5 * 60_000;

export function useInboxPolling(
  revision: string | undefined,
  fast: boolean,
  onRevision?: () => void,
) {
  const router = useRouter();
  const [offline, setOffline] = useState(false);
  const lastActivity = useRef(0);
  useEffect(() => {
    if (!revision) {
      return;
    }

    if (!lastActivity.current) {
      lastActivity.current = Date.now();
    }

    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    let pending: AbortController | undefined;
    let failures = 0;

    function schedule() {
      clearTimeout(timer);
      if (disposed || document.hidden) {
        return;
      }

      const remaining = idleMs - (Date.now() - lastActivity.current);
      if (remaining <= 0) {
        return;
      }

      const interval = failures
        ? Math.min(120_000, 30_000 * 2 ** (failures - 1))
        : fast
          ? 2000
          : 5000;

      timer = setTimeout(() => void check(), Math.min(interval, remaining));
    }

    async function check() {
      if (disposed || document.hidden || pending) {
        return;
      }

      if (Date.now() - lastActivity.current >= idleMs) {
        return;
      }

      pending = new AbortController();
      const abort = setTimeout(() => pending?.abort(), 12_000);
      try {
        const res = await fetch("/api/inbox/revision", {
          cache: "no-store",
          signal: pending.signal,
        });

        if (disposed) {
          return;
        }

        if (res.status === 401) {
          disposed = true;
          router.refresh();

          return;
        }

        if (!res.ok) {
          throw Error();
        }

        const next = await res.text();
        if (disposed) {
          return;
        }

        if (!/^[a-f0-9]{64}$/.test(next)) {
          throw Error();
        }

        failures = 0;
        setOffline(false);
        if (next !== revision) {
          if (onRevision) {
            onRevision();
          } else {
            router.refresh();
          }
        }
      } catch {
        if (!disposed) {
          failures++;
          setOffline(true);
        }
      } finally {
        clearTimeout(abort);
        pending = undefined;
        schedule();
      }
    }

    function activity() {
      const idle = Date.now() - lastActivity.current >= idleMs;
      lastActivity.current = Date.now();
      if (idle) {
        void check();
      }
    }

    function resume() {
      clearTimeout(timer);
      if (document.hidden) {
        return;
      }

      lastActivity.current = Date.now();
      void check();
    }

    const events = ["pointerdown", "keydown", "wheel", "touchstart"] as const;
    for (const name of events) {
      window.addEventListener(name, activity, { passive: true });
    }

    document.addEventListener("visibilitychange", resume);
    window.addEventListener("online", resume);
    window.addEventListener("focus", resume);
    schedule();

    return () => {
      disposed = true;
      clearTimeout(timer);
      pending?.abort();
      for (const name of events) {
        window.removeEventListener(name, activity);
      }

      document.removeEventListener("visibilitychange", resume);
      window.removeEventListener("online", resume);
      window.removeEventListener("focus", resume);
    };
  }, [revision, fast, router, onRevision]);

  return Boolean(revision) && offline;
}
