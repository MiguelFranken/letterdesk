"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, useContext } from "react";

import type { Destination, Section } from "@/lib/settings/pages";

// The sample desk shares the inbox components but has no settings controls.
export const SettingsContext = createContext<(target: Destination) => void>(
  () => {},
);

export function useSettings() {
  return useContext(SettingsContext);
}

export function useRefreshSettings() {
  const cache = useQueryClient();

  return (section: Section) => {
    void cache.invalidateQueries({ queryKey: ["settings", section] });
    if (["teams", "channels", "decisions", "connectors"].includes(section)) {
      void cache.invalidateQueries({ queryKey: ["inbox"] });
    }
  };
}
