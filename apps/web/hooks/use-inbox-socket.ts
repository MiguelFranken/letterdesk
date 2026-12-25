"use client";

import { useEffect, useEffectEvent, useState } from "react";

const idle = 300_000;

export function useInboxSocket(
  enabled: boolean,
  realtime: boolean,
  revision: string | undefined,
  refresh?: () => void,
) {
  const [status, setStatus] = useState("");
  const invalidate = useEffectEvent(() => refresh?.());
  const reconcile = useEffectEvent((current: string) => {
    if (revision !== current) {
      refresh?.();
    }
  });

  useEffect(() => {
    if (!enabled) {
      return;
    }

    const available = realtime && !!window.WebSocket;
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
      setStatus("");
    }

    function reconnect() {
      clearTimeout(watchdog);
      socket = undefined;
      setStatus("Reconnecting to live updates…");
      if (active) {
        const delay = Math.min(60_000, 1000 * 2 ** failures++);
        retry = setTimeout(connect, delay + Math.random() * 500);
      }
    }

    function connect() {
      retry = undefined;
      if (!active || socket || !available) {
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
          setStatus("");
          reconcile(data);
        }
      };

      next.onclose = ({ code }) => {
        if (socket !== next) {
          return;
        }

        if (code === 4001) {
          pause();
          location.replace("/login");

          return;
        }

        reconnect();
      };
    }

    function activity(event?: Event) {
      if (document.hidden) {
        pause();

        return;
      }

      // A failed WebSocket handshake hides its HTTP status. Check the session
      // through the inbox on the first interaction after an idle pause.
      if (!active && event) {
        invalidate();
      }

      if (!active && !available) {
        setStatus("Live updates unavailable. Refresh to see changes.");
      }

      active = true;
      clearTimeout(expiry);
      expiry = setTimeout(pause, idle);
      if (!retry && !socket) {
        connect();
      }
    }

    function resume() {
      if (document.hidden) {
        pause();

        return;
      }

      // Focus and network recovery are explicit catch-up opportunities.
      // Neither failed handshakes nor reconnect timers request inbox data.
      if (!available || !socket) {
        invalidate();
        clearTimeout(retry);
        retry = undefined;
      }

      activity();
    }

    const events = ["pointerdown", "keydown", "wheel", "touchstart"];

    for (const event of events) {
      window.addEventListener(event, activity, { passive: true });
    }

    const resumeEvents = ["focus", "online", "pageshow"];
    for (const event of resumeEvents) {
      window.addEventListener(event, resume);
    }

    window.addEventListener("pagehide", pause);
    document.addEventListener("visibilitychange", resume);
    activity();

    return () => {
      for (const event of events) {
        window.removeEventListener(event, activity);
      }

      for (const event of resumeEvents) {
        window.removeEventListener(event, resume);
      }

      window.removeEventListener("pagehide", pause);
      document.removeEventListener("visibilitychange", resume);
      pause();
    };
  }, [enabled, realtime]);

  return enabled ? status : "";
}
