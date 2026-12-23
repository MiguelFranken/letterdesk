"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@letterdesk/ui/components/button";

export function CopyButton({
  reply,
  always,
}: {
  reply: string;
  always?: boolean;
}) {
  const [status, setStatus] = useState("Copy");
  useEffect(() => {
    if (status === "Copy") return;

    const timer = setTimeout(() => setStatus("Copy"), 2000);

    return () => clearTimeout(timer);
  }, [status]);

  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label="Copy response"
        title={status}
        className={
          always
            ? undefined
            : "-ml-2 pointer-fine:opacity-0 pointer-fine:group-hover/answer:opacity-100 pointer-fine:focus-visible:opacity-100"
        }
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(reply);
            setStatus("Copied");
          } catch {
            setStatus("Select text to copy");
          }
        }}
      >
        {status === "Copied" ? <Check /> : <Copy />}
      </Button>
      <span
        aria-live="polite"
        className={
          status === "Select text to copy"
            ? "text-xs text-muted-foreground"
            : "sr-only"
        }
      >
        {status}
      </span>
    </>
  );
}
