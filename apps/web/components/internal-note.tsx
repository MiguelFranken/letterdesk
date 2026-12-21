import { useState, useTransition } from "react";
import { Lock, LoaderCircle } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { Textarea } from "@letterdesk/ui/components/textarea";
import { Timestamp } from "./workspace";
import type { InternalNote } from "@/db/schema";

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

export function NoteForm({
  editor,
  busy,
}: {
  editor: NoteEditor;
  busy: boolean;
}) {
  const [saving, save] = useTransition();
  const [error, setError] = useState(false);
  const disabled = busy || saving;
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (disabled || !editor.body.trim()) return;
        save(async () => {
          setError(false);
          try {
            await editor.save();
          } catch {
            setError(true);
          }
        });
      }}
    >
      <Textarea
        className="min-h-12 px-1 py-1"
        aria-label="Note text"
        placeholder="Leave a note for your team…"
        required
        maxLength={10000}
        disabled={disabled}
        value={editor.body}
        onChange={(e) => editor.setBody(e.target.value)}
      />
      <div className="flex items-center justify-between gap-2">
        <span role="status" className="text-xs text-warning">
          {error
            ? "Couldn’t save note. Try again."
            : "Only visible to your team"}
        </span>
        <Button type="submit" disabled={disabled || !editor.body.trim()}>
          {saving ? (
            <LoaderCircle className="motion-safe:animate-spin" />
          ) : (
            <Lock />
          )}
          Add note
        </Button>
      </div>
    </form>
  );
}
