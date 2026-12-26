import { Reply, ArrowUp, Lock, LoaderCircle } from "lucide-react";
import { useState, useTransition } from "react";

import { measureComposer } from "@/components/workspace/composer-overlay";
import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { cn } from "@letterdesk/ui/lib/utils";

import type { NoteEditor } from "./internal-note";

function submitOnCommandEnter(event: React.KeyboardEvent<HTMLTextAreaElement>) {
  if (
    event.key !== "Enter" ||
    !event.metaKey ||
    event.nativeEvent.isComposing
  ) {
    return;
  }

  event.preventDefault();
  if (!event.repeat) {
    event.currentTarget.form?.requestSubmit();
  }
}

export function Composer({
  internal,
  draft,
  onDraft,
  send,
  busy,
  enabled,
  demo,
  note,
}: {
  internal: NoteEditor;
  draft: string;
  onDraft: (value: string) => void;
  send: () => void;
  busy: boolean;
  enabled: boolean;
  demo: boolean;
  note: string;
}) {
  const [privateMode, setPrivateMode] = useState(false);
  const [saving, save] = useTransition();
  const [noteError, setNoteError] = useState(false);
  const pending = busy || saving;
  const canSubmit = privateMode
    ? Boolean(internal.body.trim())
    : enabled && Boolean(draft.trim());

  const replyLabel = demo ? "Simulate reply" : "Send reply";
  const submitLabel = privateMode ? "Add note" : replyLabel;
  const status = demo ? "Demo only · nothing will be sent" : note;

  function submit(event: React.FormEvent) {
    event.preventDefault();
    if (pending || !canSubmit) {
      return;
    }

    if (!privateMode) {
      send();

      return;
    }

    save(async () => {
      setNoteError(false);
      try {
        await internal.save();
      } catch {
        setNoteError(true);
      }
    });
  }

  const input = "col-start-1 row-start-1 min-h-12 px-1 py-1";
  const mode =
    "inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-meta font-medium text-muted-foreground hover:text-foreground pointer-coarse:h-9";

  return (
    <div
      ref={measureComposer}
      data-composer=""
      className="composer-overlay shrink-0 px-3 pb-3 sm:px-8 sm:pb-6 lg:px-12"
    >
      <form
        onSubmit={submit}
        className={cn(
          "pointer-events-auto mx-auto flex backdrop-blur-md max-h-[55dvh] max-w-reading flex-col gap-2 overflow-y-auto rounded-xl border p-2.5 motion-safe:transition-colors",
          privateMode
            ? "border-warning/30 bg-warning/15 focus-within:border-warning"
            : "border-input bg-elevated/70 focus-within:border-ring",
        )}
      >
        {/* Both drafts size one grid row so toggling modes never resizes the composer. */}
        <div className="grid shrink-0 grid-cols-1">
          <Textarea
            className={cn(input, privateMode && "invisible")}
            aria-label="Reply"
            onKeyDown={submitOnCommandEnter}
            disabled={pending || privateMode}
            placeholder={enabled ? "Write a reply…" : "Replies are unavailable"}
            value={draft}
            maxLength={30_000}
            onChange={(event) => onDraft(event.target.value)}
          />
          <Textarea
            className={cn(
              input,
              "placeholder:text-warning/90",
              !privateMode && "invisible",
            )}
            onKeyDown={submitOnCommandEnter}
            aria-label="Note text"
            disabled={pending || !privateMode}
            placeholder="Write a private note for your team…"
            value={internal.body}
            maxLength={10_000}
            onChange={(event) => internal.setBody(event.target.value)}
          />
        </div>
        <div className="flex shrink-0 items-center justify-between gap-2">
          <div
            role="group"
            aria-label="Compose"
            className="flex items-center gap-0.5"
          >
            <button
              type="button"
              aria-pressed={!privateMode}
              className={cn(
                mode,
                "aria-pressed:bg-selected aria-pressed:text-foreground",
              )}
              onClick={() => setPrivateMode(false)}
            >
              <Reply size={13} /> Reply
            </button>
            <button
              type="button"
              aria-pressed={privateMode}
              title="Only visible to your team"
              className={cn(
                mode,
                "aria-pressed:bg-warning/10 aria-pressed:text-warning",
              )}
              onClick={() => setPrivateMode(true)}
            >
              <Lock size={13} /> Internal note
            </button>
          </div>
          <Button
            type="submit"
            size="icon"
            title={submitLabel}
            aria-label={submitLabel}
            aria-keyshortcuts="Meta+Enter"
            disabled={pending || !canSubmit}
          >
            {pending ? (
              <LoaderCircle className="motion-safe:animate-spin" />
            ) : (
              <ArrowUp />
            )}
          </Button>
        </div>
        <span
          role="status"
          className="text-meta text-muted-foreground empty:hidden"
        >
          {noteError ? "Couldn’t save note. Try again." : status}
        </span>
      </form>
    </div>
  );
}
