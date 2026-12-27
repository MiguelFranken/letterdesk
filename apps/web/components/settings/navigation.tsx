"use client";

import {
  Zap,
  Tags,
  BookOpen,
  KeyRound,
  Users,
  Plug,
  Bot,
  Server,
  UserRound,
  Search,
  ShieldCheck,
  LockKeyhole,
} from "lucide-react";
import { useState } from "react";

import { useSettings } from "@/hooks/use-settings";
import { pages } from "@/lib/settings/pages";
import type { Section } from "@/lib/settings/pages";
import { Input } from "@letterdesk/ui/components/input";
import { Select } from "@letterdesk/ui/components/select";

const icons = {
  decisions: Tags,
  developer: KeyRound,
  drafting: Zap,
  teams: Users,
  channels: Plug,
  security: ShieldCheck,
  privacy: LockKeyhole,
  agent: Bot,
  memory: BookOpen,
  connectors: Server,
  account: UserRound,
};

export function SettingsNav({
  owner,
  active,
}: {
  owner: boolean;
  active: Section;
}) {
  const open = useSettings();
  const [query, setQuery] = useState("");
  const allowed = pages.filter((p) => owner || !("private" in p));
  const visible = allowed.filter((p) =>
    [p.group, p.title, p.description]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );

  return (
    <nav
      aria-label="Settings"
      className="shrink-0 border-b bg-panel md:w-60 md:overflow-y-auto md:border-r md:border-b-0"
    >
      <div className="p-3 pr-14 md:p-4 md:pt-6">
        <Select
          aria-label="Settings page"
          className="w-full bg-background md:hidden"
          value={active}
          placeholder="Settings"
          items={allowed.map((page) => ({ value: page.id, label: page.title }))}
          onValueChange={(page) => open({ section: page })}
        />
        <div className="hidden md:block">
          <label className="relative block">
            <Search
              aria-hidden
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search settings"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="pl-9"
              placeholder="Search settings…"
            />
          </label>
          {Array.from(new Set(visible.map((p) => p.group))).map((group) => (
            <div key={group} className="mt-5 space-y-0.5">
              <h2 className="mb-1 px-3 text-meta font-medium text-muted-foreground">
                {group}
              </h2>
              {visible
                .filter((p) => p.group === group)
                .map((p) => {
                  const Icon = icons[p.id];

                  return (
                    <button
                      type="button"
                      key={p.id}
                      onClick={() => open({ section: p.id })}
                      aria-current={active === p.id ? "page" : undefined}
                      className="flex w-full items-center gap-2.5 rounded-md px-3 py-1.5 text-ui text-muted-foreground hover:bg-selected hover:text-foreground aria-[current=page]:bg-selected aria-[current=page]:text-foreground"
                    >
                      <Icon size={16} />
                      {p.title}
                    </button>
                  );
                })}
            </div>
          ))}
          {!visible.length && (
            <p className="mt-5 text-ui text-muted-foreground">
              No matching settings
            </p>
          )}
        </div>
      </div>
    </nav>
  );
}
