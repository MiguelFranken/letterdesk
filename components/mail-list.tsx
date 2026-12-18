import { useEffect, useRef } from "react";
import { Inbox, Search, SearchX } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Timestamp } from "./workspace";
import type { Message } from "@/lib/mail";

export function MailList({
  query,
  search,
  count,
  threads,
  active,
  select,
  actions,
  status,
}: {
  query: string;
  search: (value: string) => void;
  count: number;
  threads: Message[][];
  active?: string;
  select: (id: string) => void;
  actions: React.ReactNode;
  status: string;
}) {
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        !field.current?.getClientRects().length ||
        event.target instanceof HTMLInputElement ||
        event.target instanceof HTMLTextAreaElement
      )
        return;
      event.preventDefault();
      field.current.focus();
    }
    window.addEventListener("keydown", focus);
    return () => window.removeEventListener("keydown", focus);
  }, []);
  return (
    <>
      <div className="flex min-h-toolbar shrink-0 items-center justify-between gap-2 px-4">
        <h1 className="flex items-center gap-2 font-heading">
          <Inbox aria-hidden size={16} className="text-muted-foreground" />
          Inbox<Badge variant="secondary">{count}</Badge>
        </h1>
        <div className="flex items-center">{actions}</div>
      </div>
      <div className="relative mx-3 mb-3 shrink-0">
        <Search
          aria-hidden
          size={15}
          className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          id="mail-search"
          ref={field}
          aria-label="Search mail"
          aria-keyshortcuts="/"
          className="pl-9"
          placeholder="Search mail"
          value={query}
          onChange={(e) => search(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              search("");
              field.current?.blur();
            }
          }}
        />
        {!query && (
          <kbd
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-2 hidden -translate-y-1/2 rounded border border-input px-1.5 font-mono text-xs text-muted-foreground md:block"
          >
            /
          </kbd>
        )}
      </div>
      <nav
        aria-label="Conversations"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1"
      >
        {threads.map((ms) => {
          const latest = ms[0],
            person = ms.find((m) => m.status === "received");
          return (
            <button
              type="button"
              id={"thread-" + latest.thread}
              key={latest.thread}
              aria-pressed={latest.thread === active}
              onClick={() => select(latest.thread)}
              className="mb-1 flex w-full flex-col gap-0.5 rounded-lg border border-transparent px-3 py-3 text-left text-ui hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:border-border aria-pressed:bg-selected motion-safe:transition-colors motion-safe:duration-150"
            >
              <span className="flex w-full items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-medium text-body">
                  {person?.sender}
                </span>
                <Timestamp value={latest.created_at} />
              </span>
              <span className="flex w-full items-center gap-2">
                <span className="truncate font-heading">
                  {latest.subject || "(No subject)"}
                </span>
                {ms.length > 1 && (
                  <span className="font-mono text-xs text-muted-foreground">
                    {ms.length}
                  </span>
                )}
              </span>
              <span className="w-full truncate text-muted-foreground">
                {latest.body}
              </span>
            </button>
          );
        })}
        {!threads.length && (
          <div
            role="status"
            className="flex flex-col items-center gap-2 py-10 text-ui text-muted-foreground"
          >
            {query ? <SearchX size={20} /> : <Inbox size={20} />}
            {query ? "No matches" : "No conversations yet"}
          </div>
        )}
      </nav>
      <p
        className="shrink-0 border-t px-4 py-3 text-xs leading-5 text-muted-foreground"
        role="status"
      >
        {status}
      </p>
    </>
  );
}
