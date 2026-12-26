"use client";

import { Check, Copy } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { IconButton } from "../../components/icon-button";
import { cn } from "../../lib/utils";

export type CopyButtonProps = {
  value: string;
  label: string;
  className?: string;
  showStatus?: boolean;
  copiedLabel?: string;
  errorLabel?: string;
};

export function CopyButton({
  value,
  label,
  className,
  showStatus = false,
  copiedLabel = "Copied",
  errorLabel = "Copy manually",
}: CopyButtonProps) {
  const [result, setResult] = useState<{ value: string; copied: boolean }>();
  const request = useRef(0);
  const feedback = result?.value === value ? result : undefined;

  useEffect(() => {
    if (!result) {
      return;
    }

    const timer = setTimeout(() => setResult(undefined), 2000);

    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    const current = ++request.current;
    try {
      await navigator.clipboard.writeText(value);
      if (current === request.current) {
        setResult({ value, copied: true });
      }
    } catch {
      if (current === request.current) {
        setResult({ value, copied: false });
      }
    }
  }

  const status = feedback?.copied ? copiedLabel : errorLabel;

  return (
    <>
      <IconButton
        label={label}
        title={feedback ? status : label}
        className={className}
        icon={feedback?.copied ? Check : Copy}
        onClick={() => void copy()}
      />
      <span
        role="status"
        className={cn(
          "text-meta text-muted-foreground",
          !showStatus && feedback?.copied !== false && "sr-only",
        )}
      >
        {feedback && status}
      </span>
    </>
  );
}
