"use client";

import { saveResendSignature } from "@/actions/settings/channels";
import { pendingWrites, useAutosave } from "@/hooks/use-autosave";
import { useRefreshSettings } from "@/hooks/use-settings";
import { typingDelay } from "@/lib/settings/autosave";
import { TextEditor } from "@letterdesk/ui/patterns/editor/text-editor";

const writes = pendingWrites<string>();

export function ResendSignature({ signature }: { signature: string | null }) {
  const refresh = useRefreshSettings();
  const { value, update, reset } = useAutosave(
    writes,
    "resend-signature",
    { value: signature ?? "", version: signature },
    async (next, previous) => {
      const saved = await saveResendSignature(previous.version, next);
      refresh("channels");

      return { value: saved ?? "", version: saved };
    },
    "Couldn’t save the signature. Use up to 2,000 characters and try again.",
  );

  return (
    <div className="grid gap-2">
      Email signature
      <TextEditor
        key={reset}
        label="Email signature"
        initialValue={value}
        onChange={(text) => update(text, typingDelay)}
      />
      <p className="text-meta text-muted-foreground">
        Automatically added to every email reply. Leave blank to send without a
        signature.
      </p>
    </div>
  );
}
