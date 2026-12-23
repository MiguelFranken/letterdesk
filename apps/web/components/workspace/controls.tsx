"use client";

import { Moon, Sun, Mail } from "lucide-react";
import { useTheme } from "next-themes";

import { Button } from "@letterdesk/ui/components/button";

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
