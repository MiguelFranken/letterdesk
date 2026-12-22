"use client";
import { ThreadDecisions, DecisionFilter } from "@/components/thread-decisions";
import { type Catalog, matchesFilter } from "@/lib/decisions/types";
import { ResizeHandle } from "@/components/resize-handle";
import { useInboxPolling } from "./use-inbox-polling";
import {
  mailboxOf,
  groupThreads,
  searchThreads,
  optimisticSettlement,
  prependOnce,
} from "@/lib/inbox";
import {
  startTransition,
  useOptimistic,
  useMemo,
  useState,
  useTransition,
  useEffect,
  useRef,
} from "react";
import Link from "next/link";
import { useRouter, usePathname } from "next/navigation";
import {
  PanelLeftClose,
  PanelLeftOpen,
  BookOpen,
  Settings,
  LogOut,
  RefreshCw,
} from "lucide-react";
import { Brand, ThemeToggle, Tool, initials } from "@/components/workspace";
import { MailList } from "@/components/mail-list";
import {
  Composer,
  History,
  ConversationBar,
  EmptyConversation,
} from "@/components/conversation";
import { cn } from "@letterdesk/ui/lib/utils";
import { Welcome } from "./welcome";
import { Button } from "@letterdesk/ui/components/button";

import { Badge } from "@letterdesk/ui/components/badge";
import type { InternalNote } from "@/db/schema";
import { scheduledMessage } from "@/components/settlement-timer";
import {
  cancelAutoSettlement,
  addNote,
  setSettled,
  reply,
  sync,
} from "./actions";
import type { Message } from "@/lib/mail";

import { samples } from "@/lib/samples";
import { DraftPanel } from "@/components/draft-panel";

export function Gate({ person }: { person?: { name: string; email: string } }) {
  const [demo, setDemo] = useState(false);
  if (demo)
    return (
      <Desk
        demo
        messages={samples}
        connected={false}
        webhook={false}
        exit={() => setDemo(false)}
      />
    );
  return <Welcome person={person} demo={() => setDemo(true)} />;
}
const emptyNotes: InternalNote[] = [];
const emptyIds: string[] = [];
export function Desk({
  decisions,
  messages,
  mailbox,
  account,
  connected,
  suggestions = [],
  notes = emptyNotes,
  onRevision,
  settledIds = emptyIds,
  revision,
  bridge = false,
  webhook,
  servers = [],
  demo = false,
  exit,
}: {
  decisions?: Catalog;
  messages: Message[];
  mailbox?: string;
  account?: { name: string; email: string };
  connected: boolean;
  suggestions?: import("@/lib/reply-drafts").ReplyDraft[];
  notes?: InternalNote[];
  onRevision?: () => void;
  settledIds?: string[];
  revision?: string;
  bridge?: boolean;
  webhook: boolean;
  servers?: { id: string; name: string; status?: string }[];
  demo?: boolean;
  exit?: () => void;
}) {
  const router = useRouter();
  const [selected, select] = useState<string>(),
    [query, search] = useState(""),
    [note, notify] = useState(""),
    [busy, run] = useTransition();
  const [local, setLocal] = useState<Message[]>([]);
  const [demoNotes, setDemoNotes] = useState<InternalNote[]>([]);

  const [demoSettled, setDemoSettled] = useState<string[]>([]);
  const [expanded, setExpanded] = useState(false);
  const [searchExpanded, setSearchExpanded] = useState(true);
  const settledBase = demo ? demoSettled : settledIds;
  const base = useMemo(
    () => ({ settled: new Set(settledBase), pending: new Set<string>() }),
    [settledBase],
  );
  const [{ settled, pending }, previewSettlement] = useOptimistic(
    base,
    optimisticSettlement,
  );
  const [visibleMail, previewReply] = useOptimistic(
    messages,
    prependOnce<Message>,
  );
  const [visibleNotes, previewNote] = useOptimistic(
    demo ? demoNotes : notes,
    prependOnce<InternalNote>,
  );
  const groups = useMemo(
    () => groupThreads(demo ? [...local, ...messages] : visibleMail),
    [demo, local, messages, visibleMail],
  );
  const agentRef = useRef<import("@/components/reply-draft").AttachDraft>(null);
  const [agent, setAgent] = useState(false);
  const [collapsed, collapse] = useState(false);
  const [decisionFilter, setDecisionFilter] = useState("");
  const [channel, filter] = useState("");
  const channels = useMemo(
    () =>
      Array.from(
        new Set([
          ...(mailbox ? [mailbox] : []),
          ...groups.map((ms) => mailboxOf(ms[0])),
        ]),
      ),
    [groups, mailbox],
  );
  const filtered = useMemo(
    () =>
      channel ? groups.filter((ms) => mailboxOf(ms[0]) === channel) : groups,
    [groups, channel],
  );
  const matched = useMemo(() => {
    const results = searchThreads(filtered, query);
    if (!decisions || !decisionFilter) return results;
    return results.filter(([latest]) =>
      matchesFilter(decisions, latest.thread, decisionFilter),
    );
  }, [filtered, query, decisions, decisionFilter]);
  const { activeThreads, closed } = useMemo(() => {
    const activeThreads: Message[][] = [],
      closed: Message[][] = [];
    for (const ms of matched)
      (settled.has(ms[0].thread) ? closed : activeThreads).push(ms);
    return { activeThreads, closed };
  }, [matched, settled]);
  const showClosed = query ? searchExpanded && closed.length > 0 : expanded;
  const threads = showClosed ? [...activeThreads, ...closed] : activeThreads;
  const thread =
    threads.find((ms) => ms[0].thread === selected) ?? threads[0] ?? [];
  const current = thread.find((m) => m.status === "received");
  const scheduled = scheduledMessage(thread);
  const [cancelling, cancelTransition] = useTransition();
  const suggestion = suggestions.find((d) => d.source === current?.id);
  const threadNotes = useMemo(
    () => visibleNotes.filter((n) => n.thread === current?.thread),
    [visibleNotes, current?.thread],
  );

  const pendingMail = messages.find((m) => m.status === "pending");
  const importing = note.startsWith("Importing");
  const [expired, setExpired] = useState<string>();
  const [slowed, setSlowed] = useState<string>();
  const pendingId = pendingMail?.id;
  const created = pendingMail?.created_at;
  const waiting = importing || (pendingId !== expired && !!pendingId);
  const inboxVisible = usePathname() === "/";
  const offline = useInboxPolling(
    inboxVisible && !demo && (connected || waiting) ? revision : undefined,
    !!scheduledMessage(messages) ||
      importing ||
      (waiting && pendingId !== slowed),
    onRevision,
  );
  useEffect(() => {
    if (!pendingId || !created) return;
    const remaining = Date.parse(created) + 120000 - Date.now();
    const expire = setTimeout(
      () => setExpired(pendingId),
      Math.max(0, remaining),
    );
    const slow = setTimeout(() => setSlowed(pendingId), 30000);
    return () => {
      clearTimeout(expire);
      clearTimeout(slow);
    };
  }, [pendingId, created]);
  useEffect(() => {
    if (!importing) return;
    const end = setTimeout(
      () => notify((prev) => (prev.startsWith("Importing") ? "" : prev)),
      30000,
    );
    return () => clearTimeout(end);
  }, [importing]);
  function refresh() {
    router.refresh();
    notify("");
  }
  const navigation = useRef(0);
  function changeState(ms: Message[]) {
    const id = ms[0].thread;
    if (pending.has(id)) return;
    const closing = !settled.has(id);
    const moving = closing && current?.thread === id;
    const turn = ++navigation.current;
    if (moving) {
      const index = activeThreads.indexOf(ms);
      const next = activeThreads[index + 1] ?? activeThreads[index - 1];
      select(
        window.matchMedia("(max-width: 47.99rem)").matches
          ? undefined
          : next?.[0].thread,
      );
    } else if (current?.thread === id) select(id);
    notify("");
    if (demo) {
      setDemoSettled((prev) =>
        closing ? [...prev, id] : prev.filter((x) => x !== id),
      );
      return;
    }
    startTransition(async () => {
      previewSettlement({ thread: id, settled: closing });
      try {
        const ok = await setSettled({
          thread: id,
          settled: closing,
          received: ms.filter((m) => m.status === "received").map((m) => m.id),
        });
        if (ok) return;
        notify("New mail arrived. Review the conversation before settling.");
      } catch {
        notify("Could not update the conversation. Try again.");
      }
      // Never pull an agent out of a different conversation on a late failure.
      if (moving && turn === navigation.current) select(id);
    });
  }
  const position = threads.indexOf(thread);
  const returnTo = useRef<string | null>(null);
  function open(id: string) {
    navigation.current++;
    select(id);
    requestAnimationFrame(() => {
      if (window.matchMedia("(max-width: 47.99rem)").matches)
        document.getElementById("subject")?.focus({ preventScroll: true });
    });
  }
  function back() {
    setAgent(false);
    navigation.current++;
    returnTo.current = current?.thread ?? "";
    select(undefined);
  }
  useEffect(() => {
    if (selected || returnTo.current === null) return;
    const row = document.getElementById("thread-" + returnTo.current);
    returnTo.current = null;
    (row ?? document.getElementById("mail-search"))?.focus();
  }, [selected]);
  const status = note || (offline ? "Can’t refresh the inbox. Retrying…" : "");
  return (
    <main className="flex h-dvh overflow-hidden bg-background max-md:flex-col">
      <aside
        className={cn(
          "relative w-full shrink-0 flex-col max-md:h-full max-md:!w-full md:max-w-[var(--pane-max,33vw)] md:flex md:w-mailbox md:border-r",
          selected && current ? "hidden" : "flex",
          collapsed && "md:hidden",
          agent && current && "md:max-xl:hidden",
        )}
      >
        <ResizeHandle side="left" />
        <header className="flex min-h-toolbar shrink-0 items-center justify-between gap-1 border-b px-3 md:pl-4">
          <Brand />
          <div className="flex items-center gap-2">
            {demo && <Badge>Demo</Badge>}
            <Tool
              className="hidden md:inline-flex"
              label="Close sidebar"
              icon={PanelLeftClose}
              onClick={() => collapse(true)}
            />
          </div>
        </header>
        <MailList
          decisions={decisions}
          decisionFilter={
            decisions && (
              <DecisionFilter
                catalog={decisions}
                value={decisionFilter}
                change={(value) => {
                  navigation.current++;
                  select(undefined);
                  setDecisionFilter(value);
                }}
              />
            )
          }
          query={query}
          search={(value) => {
            navigation.current++;
            search(value);
            setSearchExpanded(true);
          }}
          count={activeThreads.length}
          channels={channels}
          channel={channel}
          demo={demo}
          filter={(value) => {
            navigation.current++;
            filter(value);
            select(undefined);
          }}
          threads={activeThreads}
          closed={closed}
          expanded={showClosed}
          setExpanded={(value) => {
            if (query) setSearchExpanded(value);
            else setExpanded(value);
            if (!value && current && settled.has(current.thread))
              select(undefined);
          }}
          changeState={changeState}
          pending={pending}
          active={current?.thread}
          select={open}
          status={status}
          actions={
            <footer className="shrink-0">
              <div className="flex items-center gap-1 px-3 py-2">
                <div className="mr-auto flex min-w-0 items-center gap-0.5">
                  {!demo && (
                    <Link
                      href="/settings/teams"
                      scroll={false}
                      aria-label="Settings"
                      title="Settings"
                      className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-selected hover:text-foreground"
                    >
                      <Settings size={16} />
                    </Link>
                  )}
                  <a
                    href="/docs"
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Documentation"
                    title="Documentation"
                    className="grid size-8 place-items-center rounded-md text-muted-foreground hover:bg-selected hover:text-foreground"
                  >
                    <BookOpen size={16} />
                  </a>
                  <ThemeToggle />
                  {demo && (
                    <Tool
                      label="Exit inbox"
                      icon={LogOut}
                      onClick={() => exit?.()}
                    />
                  )}
                </div>
                {!demo && (
                  <>
                    {connected && !bridge && (
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() =>
                          run(async () => {
                            try {
                              const n = await sync();
                              notify(
                                n
                                  ? "Importing " + n + " messages…"
                                  : "Up to date",
                              );
                              router.refresh();
                            } catch {
                              notify("Couldn’t load new messages. Try again.");
                            }
                          })
                        }
                      >
                        Sync mail
                      </Button>
                    )}

                    <Tool label="Refresh" icon={RefreshCw} onClick={refresh} />
                  </>
                )}
              </div>
              {account && (
                <div className="flex items-center gap-2.5 border-t px-4 py-3">
                  <span
                    aria-hidden
                    className="grid size-8 shrink-0 place-items-center rounded-full bg-identity/10 text-xs font-medium text-identity uppercase"
                  >
                    {initials(account.name)}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div
                      className="truncate text-ui font-medium"
                      title={account.name}
                    >
                      {account.name}
                    </div>
                    <div
                      className="truncate text-xs text-muted-foreground"
                      title={account.email}
                    >
                      {account.email}
                    </div>
                  </div>
                  <Button
                    variant="ghost"
                    className="gap-1.5 px-1.5"
                    disabled={busy}
                    onClick={() =>
                      run(async () => {
                        const res = await fetch("/api/auth/sign-out", {
                          method: "POST",
                          headers: { "Content-Type": "application/json" },
                          body: "{}",
                        }).catch(() => null);
                        if (res?.ok) window.location.replace("/");
                        else notify("Sign out failed. Try again.");
                      })
                    }
                  >
                    <LogOut />
                    Log out
                  </Button>
                </div>
              )}
            </footer>
          }
        />
      </aside>
      <section
        aria-label="Conversation"
        className={cn(
          "relative min-h-0 min-w-0 flex-1 flex-col overflow-hidden md:flex",
          agent && "max-md:[&>[data-composer]]:hidden",
          selected && current ? "flex" : "hidden",
        )}
      >
        {current ? (
          <>
            <ConversationBar
              agent={agent}
              toggleAgent={() => setAgent(!agent)}
              openSidebar={
                collapsed
                  ? () => {
                      if (window.innerWidth < 1280) setAgent(false);
                      collapse(false);
                    }
                  : undefined
              }
              settled={settled.has(current.thread)}
              changeState={() => changeState(thread)}
              busy={pending.has(current.thread) || cancelling}
              deadline={scheduled?.autoSettlement}
              cancel={() => {
                if (scheduled)
                  cancelTransition(async () => {
                    try {
                      if (
                        !(await cancelAutoSettlement(
                          scheduled.id,
                          scheduled.autoSettlement,
                        ))
                      )
                        notify("The conversation has already changed.");
                      onRevision?.();
                    } catch {
                      notify("Could not stop automatic settlement. Try again.");
                    }
                  });
              }}
              position={position}
              total={threads.length}
              move={(step) => open(threads[position + step][0].thread)}
              back={back}
            />
            {decisions && (
              <ThreadDecisions
                key={current.thread}
                catalog={decisions}
                thread={current.thread}
                refresh={onRevision}
                settle={() => changeState(thread)}
              />
            )}
            <History
              editor={account?.name}
              suggestion={suggestion}
              attachDraft={(draft, show) => {
                if (show) {
                  setAgent(true);
                  select(current.thread);
                }
                agentRef.current?.(draft, show);
              }}
              canSend={connected && current.recipient === mailbox}
              thread={thread}
              current={current}
              notes={threadNotes}
            />
          </>
        ) : (
          <>
            {collapsed && (
              <Tool
                label="Open sidebar"
                icon={PanelLeftOpen}
                className="absolute top-2 left-2 hidden md:inline-flex"
                onClick={() => collapse(false)}
              />
            )}
            <EmptyConversation
              allSettled={
                filtered.length > 0 && !query && !activeThreads.length
              }
              query={query}
              automatic={bridge || webhook}
              connected={connected}
            />
          </>
        )}
        <ThreadEditor
          current={current}
          demo={demo}
          enabled={demo || (connected && current?.recipient === mailbox)}
          note={note}
          editing={(id) => {
            navigation.current++;
            select(id);
          }}
          save={async (entry) => {
            if (demo) setDemoNotes((prev) => [entry, ...prev]);
            else {
              previewNote({ ...entry, author: "Saving…" });
              await addNote({
                thread: entry.thread,
                body: entry.body,
                id: entry.id,
              });
            }
          }}
          submit={async (message) => {
            if (demo) setLocal((prev) => [message, ...prev]);
            else {
              previewReply(message);
              await reply(message.thread, message.body, message.id);
            }
          }}
          notify={notify}
        />
      </section>
      {current && (
        <DraftPanel
          servers={servers}
          ref={agentRef}
          suggestion={suggestion}
          recipient={current.sender}
          enabled={demo || (connected && current.recipient === mailbox)}
          sendReply={async (body, id, original) => {
            if (demo)
              setLocal((prev) => [
                {
                  ...current,
                  id,
                  body,
                  sender: current.recipient,
                  recipient: current.sender,
                  created_at: new Date().toISOString(),
                  status: "sent",
                },
                ...prev,
              ]);
            else await reply(current.thread, body, id, current.id, original);
          }}
          key={current.id}
          thread={current.thread}
          subject={current.subject}
          demo={demo}
          open={agent}
          desktopOnly={!selected}
          close={() => setAgent(false)}
        />
      )}
    </main>
  );
}

// Keep per-thread drafts mounted across filters and navigation. Typing should
// only render the composer, even when the inbox contains many conversations.
function ThreadEditor({
  current,
  enabled,
  demo,
  note,
  editing,
  save,
  submit,
  notify,
}: {
  current: Message | undefined;
  enabled: boolean;
  demo: boolean;
  note: string;
  editing: (id: string) => void;
  save: (note: InternalNote) => Promise<void>;
  submit: (message: Message) => Promise<void>;
  notify: (value: string) => void;
}) {
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [privateDrafts, setPrivateDrafts] = useState<Record<string, string>>(
    {},
  );
  const [sending, setSending] = useState<Set<string>>(() => new Set());
  if (!current) return null;
  const thread = current.thread;
  const draft = drafts[thread] ?? "";
  const body = privateDrafts[thread] ?? "";
  return (
    <Composer
      key={thread}
      recipient={current.sender}
      draft={draft}
      enabled={enabled}
      demo={demo}
      note={note}
      busy={sending.has(thread)}
      onDraft={(value) => {
        editing(thread);
        setDrafts((prev) => ({ ...prev, [thread]: value }));
      }}
      internal={{
        body,
        setBody: (value) => {
          editing(thread);
          setPrivateDrafts((prev) => ({ ...prev, [thread]: value }));
        },
        save: async () => {
          await save({
            thread,
            body: body.trim(),
            id: crypto.randomUUID(),
            author: "Team",
            created_at: new Date().toISOString(),
          });
          setPrivateDrafts((prev) =>
            prev[thread] === body ? { ...prev, [thread]: "" } : prev,
          );
        },
      }}
      send={() => {
        const message: Message = {
          ...current,
          id: crypto.randomUUID(),
          sender: current.recipient,
          recipient: current.sender,
          created_at: new Date().toISOString(),
          body: draft.trim(),
          status: demo ? "sent" : "pending",
        };
        setSending((prev) => new Set(prev).add(thread));
        startTransition(async () => {
          try {
            await submit(message);
            setDrafts((prev) => ({ ...prev, [thread]: "" }));
            notify("");
          } catch {
            notify("Check delivery before trying again.");
          } finally {
            setSending((prev) => {
              const next = new Set(prev);
              next.delete(thread);
              return next;
            });
          }
        });
      }}
    />
  );
}
