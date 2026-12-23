import { startTransition, useState } from "react";

import type { Message } from "@/lib/inbox/mail";
import type { InternalNote } from "@letterdesk/database/schema";

import { Composer } from "./composer";

// Keep per-thread drafts mounted across filters and navigation. Typing should
// only render the composer, even when the inbox contains many conversations.
export function ThreadEditor({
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
  if (!current) {
    return null;
  }

  const thread = current.thread;
  const draft = drafts[thread] ?? "";
  const body = privateDrafts[thread] ?? "";

  return (
    <Composer
      key={thread}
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
          senderLabel: current.recipientLabel,
          senderPicture: undefined,
          recipientLabel: current.senderLabel,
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
