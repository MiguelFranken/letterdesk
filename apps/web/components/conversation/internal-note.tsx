import { Lock } from "lucide-react";

import type { InternalNote } from "@letterdesk/database/schema";
import { Timestamp } from "@letterdesk/ui/components/timestamp";

export function NoteEntry({ note }: { note: InternalNote }) {
  return (
    <article
      aria-label="Internal note"
      className="mx-auto max-w-reading rounded-lg border border-warning/20 bg-warning/5 px-4 py-3"
    >
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
        <span className="flex items-center gap-1.5 font-medium text-warning">
          <Lock size={13} aria-hidden />
          Internal note
        </span>
        <span className="wrap-anywhere font-medium">{note.author}</span>
        <Timestamp value={note.created_at} extended />
      </header>
      <p className="mt-2 text-sm leading-relaxed whitespace-pre-wrap wrap-anywhere text-body">
        {note.body}
      </p>
    </article>
  );
}

export type NoteEditor = {
  body: string;
  setBody: (body: string) => void;
  save: () => Promise<void>;
};
