"use client";
import { useInboxPolling } from "./use-inbox-polling";
import { useState, useTransition, useEffect } from "react";
import { useRouter } from "next/navigation";
import {
  Mail,
  ArrowLeft,
  ArrowRight,
  Inbox,
  LogOut,
  RefreshCw,
  Send,
  LockKeyhole,
  Search,
  Reply,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { unlock, logout, reply, sync } from "./actions";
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
  recipient: "hello@example.org",
  body,
  subject,
  status: "received",
  created_at: "2026-04-0" + (9 - i) + "T10:00:00Z",
}));

function Brand() {
  return (
    <div className="flex items-center gap-2 font-semibold tracking-tight">
      <span className="grid size-8 place-items-center rounded-xl bg-primary text-primary-foreground shadow-sm">
        <Mail size={18} />
      </span>
      Letterdesk
    </div>
  );
}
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
    <main className="grid min-h-dvh place-items-center bg-muted p-5">
      <section className="flex w-full max-w-sm flex-col gap-7 rounded-3xl border bg-background p-8 shadow-sm">
        <Brand />
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Open your inbox
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Sign in with your workspace password.
          </p>
        </div>
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            run(async () => {
              setError(!(await unlock(form)));
            });
          }}
        >
          <label className="flex flex-col gap-2 text-sm font-medium">
            Password
            <Input
              name="password"
              type="password"
              required
              autoComplete="current-password"
            />
          </label>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              Check your password and try again.
            </p>
          )}
          <Button size="lg" disabled={busy} type="submit">
            {busy ? "Signing in…" : "Sign in"}
            <ArrowRight />
          </Button>
        </form>
        <Button variant="outline" onClick={() => setDemo(true)}>
          Explore a sample inbox
        </Button>
      </section>
    </main>
  );
}

function stamp(date: string) {
  return new Date(date).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}
export function Desk({
  messages,
  connected,
  revision,
  bridge = false,
  webhook,
  demo = false,
  exit,
}: {
  messages: Message[];
  connected: boolean;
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
  const [drafts, setDrafts] = useState<Record<string, string>>({}),
    [local, setLocal] = useState<Message[]>([]);
  const all = [...local, ...messages];
  const ids = Array.from(new Set(all.map((m) => m.thread)));
  const threads = ids
    .map((id) => all.filter((m) => m.thread === id))
    .filter((ms) =>
      ms.some((m) =>
        [m.sender, m.subject, m.body]
          .join(" ")
          .toLowerCase()
          .includes(query.toLowerCase()),
      ),
    );
  const thread =
    threads.find((ms) => ms[0].thread === selected) ?? threads[0] ?? [];
  const current = thread.find((m) => m.status === "received");
  const draft = current ? (drafts[current.thread] ?? "") : "";
  const waiting =
    messages.some(
      (m) =>
        m.status === "pending" &&
        Date.now() - Date.parse(m.created_at) < 120000,
    ) || note.startsWith("Importing");
  const [slow, setSlow] = useState(false);
  const updates = useInboxPolling(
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
  return (
    <main className="flex h-dvh flex-col text-sm">
      <header className="flex items-center justify-between border-b px-4 py-3 md:px-6">
        <Brand />
        <div className="flex items-center gap-2">
          <Badge variant="secondary">
            {demo
              ? "Demo"
              : bridge
                ? "Bridge configured"
                : connected
                  ? webhook
                    ? "Webhook enabled"
                    : "Manual sync"
                  : "Disconnected"}
          </Badge>
          <Button
            variant="ghost"
            size="icon"
            aria-label="Exit inbox"
            onClick={() => (demo ? exit?.() : run(() => logout()))}
          >
            <LogOut />
          </Button>
        </div>
      </header>
      <div className="flex min-h-0 flex-1">
        <aside
          className={
            (selected ? "hidden md:flex" : "flex") +
            " w-full flex-col gap-4 overflow-auto border-r bg-muted/50 p-4 md:w-80 lg:w-96"
          }
        >
          <div className="flex items-center justify-between">
            <h1 className="flex items-center gap-2 text-lg font-semibold">
              <Inbox size={18} /> Inbox{" "}
              <Badge variant="outline">{ids.length}</Badge>
            </h1>
            {!demo && (
              <div className="flex gap-1">
                {connected && !bridge && (
                  <Button
                    disabled={busy}
                    variant="outline"
                    onClick={() =>
                      run(async () => {
                        try {
                          const n = await sync();
                          notify(
                            n ? "Importing " + n + " messages…" : "Up to date",
                          );
                          router.refresh();
                        } catch {
                          notify("Sync failed. Check the Resend connection.");
                        }
                      })
                    }
                  >
                    Sync mail
                  </Button>
                )}
                <Button
                  aria-label="Refresh"
                  variant="ghost"
                  size="icon"
                  onClick={refresh}
                >
                  <RefreshCw />
                </Button>
              </div>
            )}
          </div>
          <label className="relative">
            <Search
              className="absolute left-3 top-2.5 text-muted-foreground"
              size={15}
            />
            <Input
              aria-label="Search mail"
              className="bg-background pl-9"
              placeholder="Search mail"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </label>
          <div className="flex flex-col gap-1">
            {threads.map((ms) => {
              const latest = ms[0],
                person = ms.find((m) => m.status === "received");
              return (
                <button
                  key={latest.id}
                  aria-pressed={latest.thread === current?.thread}
                  className="flex flex-col gap-1 rounded-xl border border-transparent p-3 text-left transition-colors hover:bg-muted aria-pressed:border-border aria-pressed:bg-background aria-pressed:shadow-xs"
                  onClick={() => select(latest.thread)}
                >
                  <div className="flex w-full items-center gap-2">
                    <strong className="truncate font-medium">
                      {person?.sender}
                    </strong>
                    <time className="ml-auto shrink-0 text-xs text-muted-foreground">
                      {stamp(latest.created_at)}
                    </time>
                  </div>
                  <span className="w-full truncate font-semibold">
                    {latest.subject || "(No subject)"}
                  </span>
                  <span className="line-clamp-2 text-muted-foreground">
                    {latest.body}
                  </span>
                </button>
              );
            })}
            {!threads.length && (
              <p className="p-3 text-muted-foreground">
                {query ? "No matches" : "No conversations yet"}
              </p>
            )}
          </div>
          <p className="mt-auto text-xs text-muted-foreground" role="status">
            {note ||
              (demo
                ? "Sample mail only. Replies stay in this tab."
                : bridge || webhook || waiting
                  ? updates
                  : connected
                    ? "Sync checks the latest 20 received emails."
                    : "Resend is not connected.")}
          </p>
        </aside>
        <section
          className={
            (selected ? "flex" : "hidden md:flex") + " min-w-0 flex-1 flex-col"
          }
        >
          {current ? (
            <>
              <div className="flex items-center gap-2 border-b p-5">
                <Button
                  aria-label="Back"
                  variant="ghost"
                  size="icon"
                  className="md:hidden"
                  onClick={() => select(undefined)}
                >
                  <ArrowLeft />
                </Button>
                <h2 className="truncate text-lg font-semibold tracking-tight">
                  {current.subject || "(No subject)"}
                </h2>
              </div>
              <div className="flex-1 overflow-auto p-5 md:p-8">
                {[...thread].reverse().map((m) => (
                  <article
                    key={m.id}
                    className="mx-auto mb-6 max-w-3xl border-b pb-6"
                  >
                    <div className="flex items-center gap-3">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-accent font-semibold uppercase">
                        {m.sender[0]}
                      </span>
                      <span className="truncate font-medium">{m.sender}</span>
                      <time className="ml-auto shrink-0 text-xs text-muted-foreground">
                        {stamp(m.created_at)}
                      </time>
                    </div>
                    <p className="mt-5 leading-6 whitespace-pre-wrap wrap-anywhere">
                      {m.body}
                    </p>
                    {m.status !== "received" && (
                      <Badge
                        variant={
                          m.status === "failed" ? "destructive" : "secondary"
                        }
                        className="mt-3"
                      >
                        {m.status === "failed"
                          ? "Delivery unconfirmed · check Resend before resending"
                          : m.status}
                      </Badge>
                    )}
                  </article>
                ))}
              </div>
              <form
                className="m-4 flex flex-col gap-3 rounded-2xl border p-4 shadow-sm md:m-7"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!draft.trim() || busy) return;
                  const id = crypto.randomUUID();
                  run(async () => {
                    try {
                      if (demo)
                        setLocal((prev) => [
                          {
                            ...current,
                            id,
                            sender: current.recipient,
                            recipient: current.sender,
                            created_at: new Date().toISOString(),
                            body: draft,
                            status: "sent",
                          },
                          ...prev,
                        ]);
                      else await reply(current.thread, draft, id);
                      setDrafts((prev) => ({ ...prev, [current.thread]: "" }));
                      notify("");
                    } catch {
                      notify("Check delivery before trying again.");
                    }
                  });
                }}
              >
                <span className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Reply size={14} />
                  <span className="truncate">{current.sender}</span>
                </span>
                <Textarea
                  aria-label="Reply"
                  disabled={busy}
                  placeholder={
                    !connected && !demo
                      ? "Read only · sending is not configured"
                      : "Write a reply…"
                  }
                  value={draft}
                  maxLength={30000}
                  onChange={(e) => {
                    select(current.thread);
                    setDrafts({ ...drafts, [current.thread]: e.target.value });
                  }}
                />
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-muted-foreground">
                    {demo ? "Demo only · nothing will be sent" : note}
                  </span>
                  <Button
                    type="submit"
                    disabled={busy || !draft.trim() || (!connected && !demo)}
                  >
                    <Send />
                    {demo ? "Simulate reply" : "Send reply"}
                  </Button>
                </div>
              </form>
            </>
          ) : (
            <div className="m-auto flex max-w-sm flex-col items-center gap-3 p-6 text-center">
              <LockKeyhole className="text-muted-foreground" />
              <h2 className="text-xl font-semibold">
                {connected || bridge ? "Your inbox is clear" : "Connect Resend"}
              </h2>
              <p className="text-muted-foreground">
                {bridge
                  ? "New messages appear here automatically after the bridge forwards them."
                  : connected
                    ? "Sync mail to check for new conversations."
                    : "Configure a receiving address and API key in your deployment to start syncing mail."}
              </p>
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
