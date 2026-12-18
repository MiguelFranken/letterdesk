import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Check,
  Clock3,
  TriangleAlert,
  Mail,
  Reply,
  Send,
  LockKeyhole,
  SearchX,
  LoaderCircle,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Avatar, Timestamp, Tool } from "./workspace";
import type { Message } from "@/lib/mail";

export function ConversationBar({
  position,
  total,
  move,
  back,
}: {
  position: number;
  total: number;
  move: (step: number) => void;
  back: () => void;
}) {
  return (
    <header className="flex min-h-toolbar shrink-0 items-center gap-2 border-b px-2 md:pl-5 md:pr-3">
      <Tool
        label="Back"
        icon={ArrowLeft}
        onClick={back}
        className="md:hidden"
      />
      <Mail
        aria-hidden
        size={16}
        className="hidden text-muted-foreground md:block"
      />
      <span className="font-medium text-body">Conversation</span>
      <span className="ml-auto mr-1 font-mono text-xs text-muted-foreground">
        {position + 1} / {total}
      </span>
      <div className="flex">
        <Tool
          label="Previous conversation"
          onClick={() => move(-1)}
          disabled={position <= 0}
          icon={ChevronUp}
        />
        <Tool
          label="Next conversation"
          onClick={() => move(1)}
          disabled={position >= total - 1}
          icon={ChevronDown}
        />
      </div>
    </header>
  );
}

function Delivery({ status }: { status: Message["status"] }) {
  if (status === "received") return null;
  if (status === "failed")
    return (
      <Badge variant="destructive">
        <TriangleAlert />
        Delivery unconfirmed · check Resend before resending
      </Badge>
    );
  return status === "sent" ? (
    <Badge variant="success">
      <Check />
      Sent
    </Badge>
  ) : (
    <Badge variant="pending">
      <Clock3 />
      Pending
    </Badge>
  );
}

export function History({
  current,
  thread,
}: {
  current: Message;
  thread: Message[];
}) {
  return (
    <div
      key={current.thread}
      className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-5 pb-4 md:px-8 md:pt-8 lg:px-12"
    >
      <div className="mx-auto max-w-reading">
        <h2
          tabIndex={-1}
          id="subject"
          className="mb-6 text-xl leading-tight font-heading tracking-tight wrap-anywhere md:text-2xl"
        >
          {current.subject || "(No subject)"}
        </h2>
        <div className="divide-y divide-subtle">
          {[...thread].reverse().map((m) => (
            <article key={m.id} className="py-6 first:pt-0">
              <header className="flex items-center gap-3">
                <Avatar email={m.sender} own={m.status !== "received"} />
                <div className="min-w-0 flex-1">
                  <div className="text-ui font-medium wrap-anywhere">
                    {m.sender}
                  </div>
                  <div className="text-xs leading-5 wrap-anywhere text-muted-foreground">
                    To {m.recipient}
                  </div>
                </div>
                <Timestamp value={m.created_at} extended />
              </header>
              <div className="mt-4 flex flex-col items-start gap-3 sm:pl-10">
                <p className="max-w-prose text-reading whitespace-pre-wrap text-body wrap-anywhere">
                  {m.body}
                </p>
                <Delivery status={m.status} />
              </div>
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Composer({
  recipient,
  draft,
  onDraft,
  send,
  busy,
  enabled,
  demo,
  note,
}: {
  recipient: string;
  draft: string;
  onDraft: (value: string) => void;
  send: () => void;
  busy: boolean;
  enabled: boolean;
  demo: boolean;
  note: string;
}) {
  return (
    <div className="shrink-0 px-3 pb-3 sm:px-8 sm:pb-6 lg:px-12">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (enabled && draft.trim() && !busy) send();
        }}
        className="mx-auto flex max-w-reading flex-col gap-3 rounded-xl border border-input bg-elevated p-3 focus-within:border-ring motion-safe:transition-colors sm:p-4"
      >
        <div className="flex items-center gap-2 text-ui text-muted-foreground">
          <Reply size={15} aria-hidden />
          <span className="shrink-0">Reply to</span>
          <span className="truncate text-body" title={recipient}>
            {recipient}
          </span>
        </div>
        <Textarea
          aria-label="Reply"
          disabled={busy}
          placeholder={
            enabled ? "Write a reply…" : "Read only · sending is not configured"
          }
          value={draft}
          maxLength={30000}
          onChange={(e) => onDraft(e.target.value)}
        />
        <div className="flex items-center justify-between gap-2">
          <span role="status" className="text-xs text-muted-foreground">
            {demo ? "Demo only · nothing will be sent" : note}
          </span>
          <Button type="submit" disabled={busy || !draft.trim() || !enabled}>
            {busy ? (
              <LoaderCircle className="motion-safe:animate-spin" />
            ) : (
              <Send />
            )}
            {demo ? "Simulate reply" : "Send reply"}
          </Button>
        </div>
      </form>
    </div>
  );
}

export function EmptyConversation({
  query,
  bridge,
  connected,
}: {
  query: string;
  bridge: boolean;
  connected: boolean;
}) {
  const Icon = query ? SearchX : connected || bridge ? Mail : LockKeyhole;
  return (
    <div className="m-auto flex max-w-sm flex-col items-center gap-2 p-6 text-center">
      <Icon size={22} className="mb-2 text-muted-foreground" />
      <h2 className="text-base font-heading">
        {query
          ? "No matching conversations"
          : connected || bridge
            ? "Your inbox is clear"
            : "Connect Resend"}
      </h2>
      <p className="text-ui text-muted-foreground">
        {query
          ? "Try another sender, subject or phrase."
          : bridge
            ? "New messages appear here automatically after the bridge forwards them."
            : connected
              ? "Sync mail to check for new conversations."
              : "Configure a receiving address and API key in your deployment to start syncing mail."}
      </p>
    </div>
  );
}
