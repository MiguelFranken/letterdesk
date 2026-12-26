import { Bot, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";

import type { DraftProgress } from "@/lib/drafts/progress";
import { Avatar } from "@letterdesk/ui/components/avatar";

export function DraftActivity({
  progress,
  openAgent,
}: {
  progress: DraftProgress;
  openAgent: () => void;
}) {
  const { status, started } = progress;
  const [delayed, setDelayed] = useState(false);

  useEffect(() => {
    if (status === "failed") {
      return;
    }

    // Stop animating if a workflow stalls, even without another socket event.
    const remaining = started + 150_000 - Date.now();
    const timer = setTimeout(() => setDelayed(true), Math.max(0, remaining));

    return () => clearTimeout(timer);
  }, [started, status]);

  const failed = status === "failed";
  const label =
    status === "queued" ? "Draft queued" : "Agent is writing a draft";

  return (
    <div className="mx-auto flex max-w-reading items-center justify-end gap-2 text-meta">
      <div
        role="status"
        aria-atomic="true"
        className="flex flex-wrap items-center gap-2 rounded-xl rounded-tr-sm bg-identity/5 px-3 py-2 text-muted-foreground"
      >
        {failed || delayed ? (
          <>
            <TriangleAlert aria-hidden size={14} className="text-warning" />
            <span>
              {failed
                ? "Agent couldn’t draft a reply."
                : "Draft is taking longer than usual."}
            </span>
            <button
              type="button"
              className="font-medium text-identity hover:underline"
              onClick={openAgent}
            >
              Open Agent
            </button>
          </>
        ) : (
          <>
            <span aria-hidden className="flex items-center gap-1 text-identity">
              {[0, 1, 2].map((dot) => (
                <span
                  key={dot}
                  className="size-1 rounded-full bg-current motion-safe:animate-pulse"
                  style={{
                    animationDelay: dot * 150 + "ms",
                    animationDuration: "1s",
                  }}
                />
              ))}
            </span>
            {label}
          </>
        )}
      </div>
      <Avatar tone="accent">
        <Bot aria-hidden size={15} />
      </Avatar>
    </div>
  );
}
