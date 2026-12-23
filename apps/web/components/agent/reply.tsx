import { CheckCircle2, Mail, LoaderCircle } from "lucide-react";
import { useState, useRef, useLayoutEffect } from "react";

import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";

export function AgentReply({
  submitted,
  streaming,
  text,
  recipient,
  disabled,
  locked,
  copy,
  edit,
  dismiss,
  send,
}: {
  submitted: boolean;
  streaming: boolean;
  text: string;
  recipient: string;
  disabled: boolean;
  locked: boolean;
  copy: React.ReactNode;
  edit: (value: string) => void;
  dismiss: () => void;
  send: () => Promise<void>;
}) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const field = editor.current;
    if (streaming && field) field.scrollTop = field.scrollHeight;
  }, [streaming, text]);

  return (
    <section
      aria-busy={streaming}
      aria-label="Agent reply"
      className="overflow-hidden rounded-xl border bg-elevated"
    >
      <header className="flex items-center gap-2 border-b px-3 py-1 text-ui font-medium">
        <Mail size={15} aria-hidden /> Reply
        <span className="flex-1" />
        {streaming ? (
          <span role="status" className="grid size-8 place-items-center">
            <LoaderCircle size={15} className="motion-safe:animate-spin" />
            <span className="sr-only">Drafting reply…</span>
          </span>
        ) : (
          copy
        )}
      </header>
      <Textarea
        ref={editor}
        className="block min-h-24 max-h-[42dvh] px-3 py-3"
        aria-label={submitted ? "Submitted reply" : "Edit agent reply"}
        rows={4}
        maxLength={30000}
        value={text}
        readOnly={submitted || busy || locked || confirm}
        onChange={(e) => edit(e.target.value)}
      />
      {error && (
        <p role="alert" className="px-3 pb-2 text-xs text-warning">
          Check delivery and the latest draft before trying again.
        </p>
      )}
      <footer className="flex flex-wrap items-center justify-end gap-2 border-t p-2">
        {submitted ? (
          <>
            <span className="mr-auto text-xs text-muted-foreground wrap-anywhere">
              To {recipient}
            </span>
            <span
              role="status"
              className="flex min-h-9 items-center gap-1.5 px-1 text-xs font-medium text-identity md:min-h-8 pointer-coarse:min-h-11"
            >
              <CheckCircle2 size={15} aria-hidden />
              Submitted for delivery
            </span>
          </>
        ) : (
          <>
            {confirm && (
              <span className="mr-auto text-xs text-muted-foreground wrap-anywhere">
                Send to {recipient}?
              </span>
            )}
            <Button
              variant="outline"
              disabled={busy || locked}
              onClick={() => (confirm ? setConfirm(false) : dismiss())}
            >
              {confirm ? "Cancel" : "Dismiss"}
            </Button>
            <Button
              disabled={busy || locked || disabled || !text.trim()}
              onClick={async () => {
                if (!confirm) {
                  setConfirm(true);

                  return;
                }

                setBusy(true);
                setError(false);
                try {
                  await send();
                } catch {
                  setError(true);
                  setConfirm(false);
                } finally {
                  setBusy(false);
                }
              }}
            >
              {busy && <LoaderCircle className="motion-safe:animate-spin" />}
              {confirm ? "Confirm send" : "Send"}
            </Button>
          </>
        )}
      </footer>
    </section>
  );
}
