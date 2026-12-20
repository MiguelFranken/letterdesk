"use client";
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
import { useRouter } from "next/navigation";
import {
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  ArrowRight,
  LogOut,
  RefreshCw,
  LockKeyhole,
} from "lucide-react";
import { Brand, ThemeToggle, Tool } from "@/components/workspace";
import { MailList } from "@/components/mail-list";
import {
  Composer,
  History,
  ConversationBar,
  EmptyConversation,
} from "@/components/conversation";
import { cn } from "@/lib/utils";
import { Field } from "@base-ui/react/field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

import { Badge } from "@/components/ui/badge";
import type { InternalNote } from "@/db/schema";
import { addNote, setSettled, reply, sync } from "./actions";
import type { Message } from "@/lib/mail";

const samples: Message[] = [
  [
    "mira",
    "Spring workshop dates",
    "Hi there,\n\nI’m planning a weekend with my sister in April. Do you have any Saturday workshops with two spots left? We’re both complete beginners.\n\nThanks so much,\nMira",
  ],
  [
    "leo",
    "Gift voucher",
    "Could you send a printable version of the voucher? It’s a birthday present.",
  ],
  [
    "sara",
    "Private group booking",
    "Hi! Would it be possible to book a private session for eight people in June?",
  ],
].map(([name, subject, body], i) => ({
  id: name,
  thread: name,
  sender: name + "@example.com",
  recipient: name === "sara" ? "groups@example.org" : "hello@example.org",
  body,
  subject,
  status: "received",
  created_at: "2026-04-0" + (9 - i) + "T10:00:00Z",
}));

export function Gate() {
  const [error, setError] = useState(false),
    [demo, setDemo] = useState(false);
  const [busy, run] = useTransition();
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
  return (
    <main className="flex min-h-dvh flex-col">
      <header className="flex items-center justify-between p-4 sm:px-6">
        <Brand />
        <ThemeToggle />
      </header>
      <section className="m-auto flex w-full max-w-sm flex-col gap-6 px-6 pt-6 pb-20">
        <div>
          <div className="mb-5 grid size-10 place-items-center rounded-xl border border-input bg-elevated text-body">
            <LockKeyhole size={19} aria-hidden />
          </div>
          <h1 className="text-2xl font-heading tracking-tight">
            Open your inbox
          </h1>
          <p className="mt-1.5 text-sm text-muted-foreground">
            Sign in to your workspace.
          </p>
        </div>
        <form
          method="post"
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(async () => {
              const response = await fetch("/api/auth/sign-in/email", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  email: form.get("email"),
                  password: form.get("password"),
                }),
              }).catch(() => null);
              if (response?.ok) window.location.replace("/");
              else setError(true);
            });
          }}
        >
          <Field.Root className="flex flex-col gap-2">
            <Field.Label className="text-ui font-medium text-body">
              Email
            </Field.Label>
            <Input name="email" type="email" autoComplete="username" required />
          </Field.Root>
          <Field.Root invalid={error} className="flex flex-col gap-2">
            <Field.Label className="text-ui font-medium text-body">
              Password
            </Field.Label>
            <Input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              aria-invalid={error}
              aria-describedby={error ? "login-error" : undefined}
            />
            {error && (
              <p
                id="login-error"
                role="alert"
                className="text-ui text-destructive"
              >
                Check your email and password or try again later.
              </p>
            )}
          </Field.Root>
          <Button type="submit" size="lg" disabled={busy}>
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </Button>
        </form>
        <div className="grid border-t pt-5">
          <Button variant="outline" size="lg" onClick={() => setDemo(true)}>
            Explore a sample inbox
          </Button>
        </div>
      </section>
    </main>
  );
}
const emptyNotes: InternalNote[] = [];
const emptyIds: string[] = [];
export function Desk({
  messages,
  mailbox,
  account,
  connected,
  notes = emptyNotes,
  settledIds = emptyIds,
  revision,
  bridge = false,
  webhook,
  demo = false,
  exit,
}: {
  messages: Message[];
  mailbox?: string;
  account?: { name: string; email: string };
  connected: boolean;
  notes?: InternalNote[];
  settledIds?: string[];
  revision?: string;
  bridge?: boolean;
  webhook: boolean;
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
  const [collapsed, collapse] = useState(false);
  const [connection, filter] = useState("");
  const connections = useMemo(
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
      connection
        ? groups.filter((ms) => mailboxOf(ms[0]) === connection)
        : groups,
    [groups, connection],
  );
  const matched = useMemo(
    () => searchThreads(filtered, query),
    [filtered, query],
  );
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
  const threadNotes = useMemo(
    () => visibleNotes.filter((n) => n.thread === current?.thread),
    [visibleNotes, current?.thread],
  );

  const waiting =
    messages.some(
      (m) =>
        m.status === "pending" &&
        Date.now() - Date.parse(m.created_at) < 120000,
    ) || note.startsWith("Importing");
  const [slow, setSlow] = useState(false);
  const offline = useInboxPolling(
    !demo && (bridge || webhook || waiting) ? revision : undefined,
    waiting && !slow,
  );
  useEffect(() => {
    setSlow(false);
    if (!waiting) return;
    const end = setTimeout(() => {
      setSlow(true);
      notify((prev) => (prev.startsWith("Importing") ? "" : prev));
    }, 30000);
    return () => clearTimeout(end);
  }, [waiting]);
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
    <main className="flex h-dvh overflow-hidden md:gap-1 md:py-2 md:pr-2">
      <aside
        className={cn(
          "w-full shrink-0 flex-col md:flex md:w-mailbox",
          selected && current ? "hidden" : "flex",
          collapsed && "md:hidden",
        )}
      >
        <header className="flex min-h-toolbar shrink-0 items-center justify-between gap-1 px-3 md:pl-4">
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
          query={query}
          search={(value) => {
            navigation.current++;
            search(value);
            setSearchExpanded(true);
          }}
          count={activeThreads.length}
          connections={connections}
          connection={connection}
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
              <div className="flex items-center gap-1 px-3 pb-2">
                <div className="mr-auto flex min-w-0 items-center gap-0.5">
                  {!demo && (
                    <Tool
                      label="Settings"
                      icon={Settings}
                      onClick={() => window.location.assign("/settings")}
                    />
                  )}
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
                    {account.name
                      .trim()
                      .split(/\s+/)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")}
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
          "relative min-w-0 flex-1 flex-col overflow-hidden bg-panel md:flex md:rounded-xl md:border",
          selected && current ? "flex" : "hidden",
        )}
      >
        {current ? (
          <>
            <ConversationBar
              openSidebar={collapsed ? () => collapse(false) : undefined}
              settled={settled.has(current.thread)}
              changeState={() => changeState(thread)}
              busy={pending.has(current.thread)}
              position={position}
              total={threads.length}
              move={(step) => open(threads[position + step][0].thread)}
              back={back}
            />
            <History thread={thread} current={current} notes={threadNotes} />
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
