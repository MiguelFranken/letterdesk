import { Trash2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";

import { deleteResendChannel } from "@/actions/settings/channels";
import { useRefreshSettings, useSettings } from "@/hooks/use-settings";
import type { Channel } from "@/lib/channels/catalog";
import { Button } from "@letterdesk/ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
} from "@letterdesk/ui/components/dialog";

export function DeleteChannel({ channel }: { channel: Channel }) {
  const navigate = useSettings();
  const refresh = useRefreshSettings();
  const [pending, start] = useTransition();
  const [target, setTarget] = useState<Channel | null>(null);

  function cancel() {
    if (!pending) {
      setTarget(null);
    }
  }

  function remove() {
    if (!target) {
      return;
    }

    start(async () => {
      try {
        const deleted = await deleteResendChannel(target.version);
        refresh("channels");
        if (!deleted) {
          toast.error(
            "The channel changed. Review its settings and try again.",
          );

          setTarget(null);

          return;
        }

        navigate({ section: "channels" });
        toast.success("Resend channel deleted");
      } catch {
        toast.error("Couldn’t delete the channel. Try again.");
      }
    });
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-5">
      <p className="text-ui text-muted-foreground">
        Deleting this channel keeps your conversation history.
      </p>
      <Button
        variant="destructive"
        className="border-destructive/25"
        onClick={() => setTarget(channel)}
      >
        <Trash2 /> Delete channel
      </Button>
      <Dialog open={!!target} onOpenChange={cancel}>
        <DialogContent className="w-[calc(100%-2rem)] max-w-sm rounded-xl border p-5">
          <DialogTitle className="text-subtitle">
            Delete Resend channel?
          </DialogTitle>
          <p className="mt-2 text-copy text-body wrap-anywhere">
            Letterdesk will stop sending and receiving mail for{" "}
            {target?.address}. This removes the saved credentials and signature.
            Existing conversations stay in your inbox.
          </p>
          {target?.mode !== "manual" && (
            <p className="mt-3 text-ui text-muted-foreground">
              {target?.mode === "bridge"
                ? "Remove the forwarding rule from your forwarding service separately."
                : "Remove the webhook in Resend separately."}
            </p>
          )}
          <div className="mt-5 flex justify-end gap-2">
            <Button variant="outline" disabled={pending} onClick={cancel}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              className="bg-destructive/10 hover:enabled:bg-destructive/15"
              disabled={pending}
              onClick={remove}
            >
              {pending ? "Deleting…" : "Delete channel"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
