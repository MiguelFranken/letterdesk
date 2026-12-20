import { useState } from "react";
import { Lock, LoaderCircle } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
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
  author: string;
  setAuthor: (name: string) => void;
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);
  const disabled = busy || saving;
  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (disabled || !editor.author.trim() || !editor.body.trim()) return;
        setSaving(true);
        setError(false);
        try {
          await editor.save();
        } catch {
          setError(true);
        } finally {
          setSaving(false);
        }
      }}
    >
      <label className="flex items-center gap-2 text-ui text-body">
        <span className="shrink-0">Your name</span>
        <Input
          className="h-8 max-w-56"
          required
          maxLength={80}
          disabled={disabled}
          value={editor.author}
          onChange={(e) => editor.setAuthor(e.target.value)}
        />
      </label>
      <Textarea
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
        <Button
          type="submit"
          disabled={disabled || !editor.author.trim() || !editor.body.trim()}
        >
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
