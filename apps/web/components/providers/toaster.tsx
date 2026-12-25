"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

export function Toaster() {
  const { resolvedTheme } = useTheme();

  return (
    <Sonner
      position="top-right"
      theme={resolvedTheme === "light" ? "light" : "dark"}
      offset={16}
    />
  );
}
