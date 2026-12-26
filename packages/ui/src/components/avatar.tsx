import type { ReactNode } from "react";

import { cn } from "../lib/utils";

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("");
}

export type AvatarProps = {
  children: ReactNode;
  label?: string;
  tone?: "neutral" | "accent";
  className?: string;
};

export function Avatar({
  children,
  label,
  tone = "neutral",
  className,
}: AvatarProps) {
  return (
    <span
      data-slot="avatar"
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full border text-meta font-medium uppercase",
        tone === "accent"
          ? "border-identity/20 bg-identity/10 text-identity"
          : "bg-selected text-body",
        className,
      )}
    >
      {children}
    </span>
  );
}
