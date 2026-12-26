import {
  Check,
  ChevronRight,
  RotateCcw,
  Inbox,
  Search,
  SearchX,
} from "lucide-react";
import { memo, useEffect, useRef } from "react";

import type { Catalog, InboxFilters } from "@/lib/decisions/types";
import type { Message } from "@/lib/inbox/mail";
import { displayAddress } from "@/lib/inbox/mail";
import {
  Collapsible,
  CollapsibleTrigger,
  CollapsibleContent,
} from "@letterdesk/ui/components/collapsible";
import { Timestamp } from "@letterdesk/ui/components/timestamp";
import { cn } from "@letterdesk/ui/lib/utils";

import {
  scheduledMessage,
  SettlementTimer,
} from "../conversation/settlement-timer";
import { DecisionBadges } from "../conversation/thread-decisions";
import { FilterMenu, FilterChips } from "./filters";
import { ProfileAvatar } from "./profile-avatar";

export function MailList({
  decisions,
  query,
  search,
  count,
  settledCount,
  more,
  threads,
  closed,
  expanded,
  setExpanded,
  changeState,
  pending,
  active,
  select,
  actions,
  channels,
  names,
  filters,
  filter,
  demo,
  status,
}: {
  decisions?: Catalog;
  query: string;
  search: (value: string) => void;
  count: number;
  settledCount?: number;
  more?: React.ReactNode;
  threads: Array<Array<Message>>;
  closed: Array<Array<Message>>;
  expanded: boolean;
  setExpanded: (v: boolean) => void;
  changeState: (ms: Array<Message>) => void;
  pending: Set<string>;
  active?: string;
  select: (id: string) => void;
  channels: Array<string>;
  names?: Record<string, string>;
  filters: InboxFilters;
  filter: (value: InboxFilters) => void;
  demo: boolean;
  actions: React.ReactNode;
  status: string;
}) {
  const searching = query || Object.values(filters).some(Boolean);
  const field = useRef<HTMLInputElement>(null);
  useEffect(() => {
    function focus(event: KeyboardEvent) {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.altKey ||
        event.ctrlKey ||
        !field.current?.getClientRects().length ||
        document.activeElement?.matches(
          "input, textarea, [contenteditable=true]",
        )
      ) {
        return;
      }

      event.preventDefault();
      field.current.focus();
    }

    window.addEventListener("keydown", focus);

    return () => window.removeEventListener("keydown", focus);
  }, []);

  function row(ms: Array<Message>, done: boolean) {
    const latest = ms[0];
    const label = done ? "Reopen" : "Settle";
    const Icon = done ? RotateCcw : Check;

    return (
      <div key={latest.thread} className="group/row relative mb-1">
        <button
          type="button"
          id={"thread-" + latest.thread}
          aria-pressed={latest.thread === active}
          onClick={() => select(latest.thread)}
          className={cn(
            "flex w-full flex-col items-start rounded-xl px-3 py-3 text-left text-ui ring-1 ring-transparent ring-inset motion-safe:transition-colors motion-safe:duration-150",
            "group-hover/row:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-selected aria-pressed:ring-border",
            done && "text-muted-foreground",
          )}
        >
          <ThreadPreview ms={ms} done={done} />
          {!done && decisions && (
            <DecisionBadges
              catalog={decisions}
              thread={latest.thread}
              pending={latest.decisionPending}
            />
          )}
        </button>
        <button
          type="button"
          aria-label={label + " " + (latest.subject || "(No subject)")}
          disabled={pending.has(latest.thread)}
          onClick={() => changeState(ms)}
          className="absolute top-0 right-1 flex h-11 items-center gap-1 px-2 text-ui font-medium text-muted-foreground opacity-0 group-focus-within/row:opacity-100 group-hover/row:opacity-100 hover:text-foreground focus-visible:opacity-100 pointer-coarse:opacity-100"
        >
          <Icon aria-hidden size={15} />
          {label}
        </button>
      </div>
    );
  }

  return (
    <>
      <div className="mb-2 flex shrink-0 items-center gap-1 border-b px-3 py-1.5">
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-muted-foreground focus-within:bg-elevated focus-within:ring-1 focus-within:ring-input">
          <Search aria-hidden size={16} className="shrink-0" />
          <input
            type="search"
            id="mail-search"
            ref={field}
            aria-label="Search mail"
            aria-keyshortcuts="/"
            className="h-9 min-w-0 flex-1 text-base text-body outline-none placeholder:text-muted-foreground md:text-sm"
            placeholder="Search"
            value={query}
            onChange={(e) => search(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                search("");
                field.current?.blur();
              }
            }}
          />
        </label>
        <FilterMenu
          demo={demo}
          filters={filters}
          catalog={decisions}
          channels={channels}
          names={names}
          onChange={filter}
        />
      </div>
      <FilterChips
        filters={filters}
        catalog={decisions}
        names={names}
        onChange={filter}
      />
      <h1 className="sr-only">Inbox {count}</h1>
      <nav
        aria-label="Conversations"
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 py-1"
      >
        {threads.map((ms) => row(ms, filters.status === "settled"))}
        {!threads.length && (
          <div
            role="status"
            className="flex flex-col items-center gap-2 py-10 text-ui text-muted-foreground"
          >
            {closed.length ? (
              <Check size={20} />
            ) : searching ? (
              <SearchX size={20} />
            ) : (
              <Inbox size={20} />
            )}
            {closed.length
              ? searching
                ? "Matches in Settled"
                : "All caught up"
              : searching
                ? "No matches"
                : "No conversations yet"}
          </div>
        )}
        {more}
      </nav>
      {!filters.status && (
        <Collapsible
          open={expanded}
          onOpenChange={setExpanded}
          className="shrink-0 border-y"
        >
          <CollapsibleTrigger className="group flex h-11 w-full items-center gap-2 px-4 text-ui font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:-outline-offset-2">
            Settled
            <span className="ml-auto tabular-nums">
              {settledCount ?? closed.length}
            </span>
            <ChevronRight
              aria-hidden
              size={15}
              className="group-aria-expanded:rotate-90 motion-safe:transition-transform"
            />
          </CollapsibleTrigger>
          <CollapsibleContent className="settled-panel overflow-hidden">
            <div className="max-h-[36dvh] overflow-y-auto overscroll-contain px-2">
              {closed.map((ms) => row(ms, true))}
              {!closed.length && (
                <p className="px-2 pb-4 text-ui text-muted-foreground">
                  No settled conversations
                </p>
              )}
            </div>
          </CollapsibleContent>
        </Collapsible>
      )}
      {actions}
      <p
        className="shrink-0 text-xs leading-5 text-muted-foreground not-empty:border-t not-empty:px-4 not-empty:py-3"
        role="status"
      >
        {status}
      </p>
    </>
  );
}

// Selection changes only affect the surrounding buttons.
const ThreadPreview = memo(function ThreadPreview({
  ms,
  done,
}: {
  ms: Array<Message>;
  done: boolean;
}) {
  const latest = ms[0];
  const total = latest.total ?? ms.length;
  const scheduled = scheduledMessage(ms);
  const incoming = ms.find((m) => m.status === "received");
  const sender =
    incoming?.senderLabel ?? displayAddress(incoming?.sender ?? "");

  const settledTitle = incoming?.sender.startsWith("instagram:")
    ? sender
    : latest.subject;

  return (
    <>
      <span className="flex w-full items-center gap-2">
        <span className="grid size-5 shrink-0 place-items-center rounded-full bg-identity/10 text-[11px] font-medium text-identity uppercase">
          <ProfileAvatar label={sender} picture={incoming?.senderPicture} />
        </span>
        <span className="min-w-0 flex-1 truncate text-xs font-medium text-body pointer-coarse:pr-20">
          {done ? settledTitle || "(No subject)" : sender}
        </span>
        <span className="min-w-20 text-right group-focus-within/row:invisible group-hover/row:invisible pointer-coarse:hidden">
          {!done && scheduled ? (
            <>
              Settle <SettlementTimer deadline={scheduled.autoSettlement} />
            </>
          ) : (
            <Timestamp value={latest.created_at} />
          )}
        </span>
      </span>
      {!done && (
        <>
          <span className="mt-1.5 flex w-full items-center gap-2">
            <span className="truncate text-sm leading-5 font-semibold tracking-tight">
              {latest.subject || "(No subject)"}
            </span>
            {total > 1 && (
              <span className="shrink-0 rounded bg-foreground/5 px-1 text-[11px] leading-4 text-muted-foreground tabular-nums">
                {total}
              </span>
            )}
          </span>
          <span className="mt-0.5 w-full truncate text-ui leading-[18px] text-muted-foreground">
            {latest.body.slice(0, 200)}
          </span>
        </>
      )}
    </>
  );
});
