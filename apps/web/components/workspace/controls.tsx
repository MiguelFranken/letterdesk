"use client";

import { Moon, Sun, Mail, type LucideIcon } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@letterdesk/ui/components/button";
import { cn } from "@letterdesk/ui/lib/utils";

export function Brand() {
  return (
    <div className="flex items-center gap-2 text-reading font-heading tracking-tight">
      <span className="grid size-6 place-items-center rounded-md bg-identity text-background">
        <Mail size={16} strokeWidth={2} />
      </span>
      Letterdesk
    </div>
  );
}

export function Tool({
  label,
  icon: Icon,
  onClick,
  disabled,
  className,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  disabled?: boolean;
  className?: string;
}) {
  return (
    <Button
      type="button"
      aria-label={label}
      title={label}
      variant="ghost"
      size="icon"
      className={className}
      disabled={disabled}
      onClick={onClick}
    >
      <Icon aria-hidden />
    </Button>
  );
}

export function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label="Switch color theme"
      title="Switch color theme"
      onClick={() => setTheme(resolvedTheme === "light" ? "dark" : "light")}
    >
      <Sun aria-hidden className="hidden dark:block" />
      <Moon aria-hidden className="dark:hidden" />
    </Button>
  );
}

export function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("");
}

export function Avatar({
  email,
  own = false,
}: {
  email: string;
  own?: boolean;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-7 shrink-0 place-items-center rounded-full border text-xs font-medium uppercase",
        own
          ? "border-identity/20 bg-identity/10 text-identity"
          : "bg-selected text-body",
      )}
    >
      {own ? <Mail aria-hidden size={14} /> : email[0]}
    </span>
  );
}

const day = new Intl.DateTimeFormat("en-GB", {
  month: "short",
  day: "numeric",
  timeZone: "UTC",
});

const time = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
});

export function Timestamp({
  value,
  extended = false,
}: {
  value: string;
  extended?: boolean;
}) {
  const date = new Date(value);

  return (
    <time
      dateTime={value}
      title={date.toUTCString()}
      className="shrink-0 text-xs font-normal text-muted-foreground tabular-nums"
    >
      {day.format(date)}
      {extended && <span> · {time.format(date)} UTC</span>}
    </time>
  );
}
