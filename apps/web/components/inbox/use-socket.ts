"use client";

import { useEffect, useEffectEvent, useState } from "react";

const idle = 300_000;

export function useInboxSocket(
  enabled: boolean,
  revision: string | undefined,
  refresh?: () => void,
) {
  const [connected, setConnected] = useState(false);
  const invalidate = useEffectEvent(() => refresh?.());
  const reconcile = useEffectEvent((current: string) => {
    if (revision !== current) {
      refresh?.();
    }
  });

  useEffect(() => {
    if (!enabled || !window.WebSocket) {
      return;
    }

    let socket: WebSocket | undefined;
    let retry: ReturnType<typeof setTimeout> | undefined;
    let watchdog: ReturnType<typeof setTimeout>;
    let expiry: ReturnType<typeof setTimeout>;
    let failures = 0;
    let active = false;

    function pause() {
      active = false;
      clearTimeout(expiry);
      clearTimeout(watchdog);
      clearTimeout(retry);
      retry = undefined;
      const previous = socket;
      socket = undefined;
      previous?.close();
      setConnected(false);
    }

    function reconnect() {
      clearTimeout(watchdog);
      socket = undefined;
      setConnected(false);
      if (active) {
        const delay = Math.min(60_000, 1000 * 2 ** failures++);
        retry = setTimeout(connect, delay + Math.random() * 500);
      }
    }

    function connect() {
      retry = undefined;
      if (!active || socket) {
        return;
      }

      const url = new URL("/api/ws", location.href);
      url.protocol = location.protocol === "https:" ? "wss:" : "ws:";
      let next: WebSocket;
      try {
        next = new WebSocket(url);
      } catch {
        reconnect();

        return;
      }

      socket = next;

      function watch() {
        clearTimeout(watchdog);
        watchdog = setTimeout(() => {
          next.close();
          reconnect();
        }, 35_000);
      }

      watch();
      next.onmessage = ({ data }) => {
        if (socket !== next || typeof data !== "string") {
          return;
        }

        watch();
        if (data === "changed") {
          invalidate();
        } else if (/^[a-f0-9]{64}$/.test(data)) {
          failures = 0;
          setConnected(true);
          reconcile(data);
        }
      };

      next.onclose = ({ code }) => {
        if (socket !== next) {
          return;
        }

        if (code === 4001) {
          pause();
          location.reload();

          return;
        }

        reconnect();
      };
    }

    function activity() {
      if (document.hidden) {
        pause();

        return;
      }

      active = true;
      clearTimeout(expiry);
      expiry = setTimeout(pause, idle);
      if (!retry && !socket) {
        connect();
      }
    }

    const events = [
      "pointerdown",
      "keydown",
      "wheel",
      "touchstart",
      "focus",
      "online",
      "pageshow",
    ];

    for (const event of events) {
      window.addEventListener(event, activity, { passive: true });
    }

    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", activity);
    activity();

    return () => {
      for (const event of events) {
        window.removeEventListener(event, activity);
      }

      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", activity);
      pause();
    };
  }, [enabled]);

  return enabled && connected;
}
