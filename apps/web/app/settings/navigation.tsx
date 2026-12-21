"use client";
import { useState } from "react";
import Link from "next/link";
import {
  Users,
  Plug,
  MousePointer2,
  Server,
  UserRound,
  Search,
} from "lucide-react";
import { pages } from "./pages";
const icons = {
  teams: Users,
  connectors: Plug,
  agent: MousePointer2,
  integrations: Server,
  account: UserRound,
};
export function SettingsNav({
  active,
  owner,
}: {
  active: string;
  owner: boolean;
}) {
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
      className="border-b bg-panel md:w-60 md:shrink-0 md:border-r md:border-b-0"
    >
      <div className="sticky top-0 p-4 md:pt-8">
        <select
          aria-label="Settings page"
          value={active}
          onChange={(e) => location.assign("/settings/" + e.target.value)}
          className="w-full rounded-lg border bg-background p-2 md:hidden"
        >
          {allowed.map((p) => (
            <option key={p.id} value={p.id}>
              {p.title}
            </option>
          ))}
        </select>
        <div className="hidden md:block">
          <label className="flex items-center gap-2 rounded-full border border-input bg-elevated px-3 py-2 text-muted-foreground focus-within:border-ring">
            <Search size={16} />
            <input
              aria-label="Search settings"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="min-w-0 flex-1 text-ui text-foreground outline-none"
              placeholder="Search settings…"
            />
          </label>
          {Array.from(new Set(visible.map((p) => p.group))).map((group) => (
            <div key={group} className="mt-6 space-y-1">
              <h2 className="mb-2 px-3 text-xs font-medium text-muted-foreground">
                {group}
              </h2>
              {visible
                .filter((p) => p.group === group)
                .map((p) => {
                  const Icon = icons[p.id];
                  return (
                    <Link
                      key={p.id}
                      href={"/settings/" + p.id}
                      prefetch={false}
                      aria-current={active === p.id ? "page" : undefined}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-ui text-muted-foreground hover:bg-selected hover:text-foreground aria-[current=page]:bg-selected aria-[current=page]:text-foreground"
                    >
                      <Icon size={16} />
                      {p.title}
                    </Link>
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
