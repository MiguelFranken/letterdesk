"use client";

import { useEffect, useRef, useState } from "react";

import { cn } from "@letterdesk/ui/lib/utils";

const collapseDistance = 48;

export function ResizeHandle({
  side,
  onCollapsedChange,
}: {
  side: "left" | "right";
  onCollapsedChange: (collapsed: boolean) => void;
}) {
  const left = side === "left";
  const min = left ? 260 : 300;
  const direction = left ? 1 : -1;
  const key = "letterdesk:width:" + side;
  const handle = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    x: number;
    width: number;
    id: number;
    collapsed: boolean;
  } | null>(null);

  const [active, setActive] = useState(false);
  const [bounds, setBounds] = useState({ width: min, max: left ? 500 : 620 });
  useEffect(() => {
    const pane = handle.current?.parentElement;
    if (!pane) {
      return;
    }

    try {
      const saved = Number(localStorage.getItem(key));
      if (saved >= min && saved <= (left ? 500 : 620)) {
        pane.style.width = saved + "px";
      }
    } catch {
      /* Storage is optional. */
    }

    const measure = (width: number) => {
      const max = Math.max(
        min,
        Math.floor(
          Math.min(
            left ? 500 : 620,
            window.innerWidth < 1280
              ? window.innerWidth - 410
              : window.innerWidth * (left ? 0.33 : 0.35),
          ),
        ),
      );

      pane.style.setProperty("--pane-max", max + "px");
      if (width) {
        pane.style.setProperty("--pane-width", width + "px");
        setBounds((previous) =>
          previous.width === width && previous.max === max
            ? previous
            : { width, max },
        );
      }
    };

    // Read the delivered border box instead of forcing layout after a CSS write.
    const observer = new ResizeObserver(([entry]) => {
      measure(Math.round(entry.borderBoxSize[0].inlineSize));
    });

    const onResize = () => measure(pane.offsetWidth);
    observer.observe(pane, { box: "border-box" });
    window.addEventListener("resize", onResize);
    onResize();

    return () => {
      observer.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, [key, left, min]);

  function resize(value?: number) {
    const pane = handle.current?.parentElement;
    if (!pane) {
      return;
    }

    pane.style.setProperty(
      "width",
      value === undefined
        ? ""
        : Math.max(min, Math.min(bounds.max, value)) + "px",
    );
  }

  function save() {
    const width = handle.current?.parentElement?.style.width;
    try {
      if (width) {
        localStorage.setItem(key, String(Number.parseFloat(width)));
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      /* Keep the in-memory width. */
    }
  }

  return (
    <div
      ref={handle}
      role="separator"
      aria-label={left ? "Resize inbox" : "Resize agent"}
      aria-orientation="vertical"
      aria-valuenow={bounds.width}
      aria-valuemin={min}
      aria-valuemax={bounds.max}
      tabIndex={0}
      data-resizing={active}
      className={cn(
        "absolute inset-y-0 z-20 hidden w-2.5 cursor-col-resize touch-none select-none items-stretch justify-center outline-none after:w-0.5 motion-safe:after:transition-colors hover:after:bg-foreground/30 focus-visible:after:bg-foreground/50 data-[resizing=true]:after:bg-foreground/45 md:flex",
        left ? "-right-1.5" : "-left-1.5",
      )}
      onPointerDown={(e) => {
        if (!e.currentTarget.parentElement || e.button !== 0 || drag.current) {
          return;
        }

        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = {
          id: e.pointerId,
          collapsed: false,
          x: e.clientX,
          width: e.currentTarget.parentElement.offsetWidth,
        };

        setActive(true);
      }}
      onPointerMove={(e) => {
        const start = drag.current;
        if (start?.id === e.pointerId) {
          const width = start.width + direction * (e.clientX - start.x);
          resize(width);

          // Keep capture until release so reversing the same drag can reopen the pane.
          const collapsed = width <= min - collapseDistance;
          if (collapsed !== start.collapsed) {
            start.collapsed = collapsed;
            onCollapsedChange(collapsed);
          }
        }
      }}
      onLostPointerCapture={(e) => {
        if (drag.current?.id === e.pointerId) {
          drag.current = null;
          setActive(false);
          save();
        }
      }}
      onDoubleClick={() => {
        resize();
        save();
      }}
      onKeyDown={(e) => {
        const width = bounds.width;
        const steps: Record<string, number> = {
          Home: min,
          End: bounds.max,
          ArrowLeft: width - direction * 16,
          ArrowRight: width + direction * 16,
        };

        if (!Object.hasOwn(steps, e.key)) {
          return;
        }

        e.preventDefault();
        e.stopPropagation();
        resize(steps[e.key]);
        save();
      }}
    />
  );
}
