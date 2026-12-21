import { useState, useTransition } from "react";
import { Check, Trash2, PenLine, LoaderCircle } from "lucide-react";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { Button } from "@letterdesk/ui/components/button";
import { reviewDraft, confirmDraft, discardDraft } from "@/app/actions";
import type { ReplyDraft } from "@/lib/reply-drafts";

export function ReplySuggestion({
  draft,
  recipient,
  enabled,
}: {
  draft: ReplyDraft;
  recipient: string;
  enabled: boolean;
}) {
  const [text, setText] = useState(draft.body);
  const [version, setVersion] = useState(draft.version);
  const [ticket, setTicket] = useState("");
  const [error, setError] = useState(false);
  const [busy, start] = useTransition();
  const [base, setBase] = useState(draft.body);
  const conflict = !busy && draft.version !== version;
  if (conflict && base === text && !ticket) {
    setBase(draft.body);
    setText(draft.body);
    setVersion(draft.version);
  }
  function act(operation: "review" | "send" | "save" | "discard") {
    setError(false);
    start(async () => {
      try {
        if (operation === "send") await confirmDraft(ticket);
        else if (operation === "discard") await discardDraft(draft.id, version);
        else {
          const result = await reviewDraft({ id: draft.id, version, text });
          setVersion(result.version);
          setText(text.trim());
          setBase(text.trim());
          if (operation === "review") setTicket(result.ticket);
        }
      } catch {
        setError(true);
        setTicket("");
      }
    });
  }
  return (
    <article
      aria-label="Suggested reply"
      className="mx-auto flex max-w-reading flex-col items-end gap-1 sm:pr-10"
    >
      <div className="flex items-center gap-1.5 py-1 text-xs font-medium text-muted-foreground">
        <PenLine size={13} /> Draft
      </div>
      <div className="w-full rounded-xl rounded-tr-sm border border-dashed border-identity/40 bg-identity/5 px-3.5 py-3 focus-within:border-identity sm:w-[84%]">
        {ticket ? (
          <p className="whitespace-pre-wrap wrap-anywhere text-sm leading-6">
            {text}
          </p>
        ) : (
          <Textarea
            aria-label="Edit suggested reply"
            className="block min-h-6 max-h-[45dvh]"
            rows={3}
            maxLength={30000}
            readOnly={busy}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        )}
      </div>
      <div className="flex flex-wrap items-center justify-end gap-1">
        {busy && (
          <LoaderCircle className="motion-safe:animate-spin" size={14} />
        )}
        {conflict ? (
          <>
            <span className="text-xs text-warning">
              A teammate changed this draft.
            </span>
            <Button
              variant="outline"
              onClick={() => {
                setTicket("");
                setText(draft.body);
                setBase(draft.body);
                setVersion(draft.version);
              }}
            >
              Load latest
            </Button>
          </>
        ) : ticket ? (
          <>
            <span className="mr-2 text-ui text-muted-foreground wrap-anywhere">
              Send to {recipient}?
            </span>
            <Button
              disabled={busy}
              variant="ghost"
              onClick={() => setTicket("")}
            >
              Cancel
            </Button>
            <Button disabled={busy || !enabled} onClick={() => act("send")}>
              Confirm send
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="ghost"
              size="icon"
              aria-label="Discard draft"
              title="Discard draft"
              disabled={busy}
              onClick={() => act("discard")}
            >
              <Trash2 />
            </Button>
            {text !== draft.body && (
              <Button
                variant="ghost"
                disabled={busy || !text.trim()}
                onClick={() => act("save")}
              >
                Save changes
              </Button>
            )}
            <Button
              size="icon"
              variant="ghost"
              title="Review before sending"
              aria-label="Review before sending"
              disabled={busy || !enabled || !text.trim()}
              onClick={() => act("review")}
            >
              <Check />
            </Button>
          </>
        )}
      </div>
      {error && (
        <p role="alert" className="text-xs text-warning">
          Couldn’t update the draft. Refresh to check the latest reply.
        </p>
      )}
    </article>
  );
}
