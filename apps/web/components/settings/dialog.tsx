"use client";

import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Component, Suspense } from "react";

import { PanelPlaceholder } from "@/components/workspace/placeholders";
import { SettingsScope } from "@/hooks/use-autosave";
import type { SettingsClient } from "@/lib/api/settings";
import type { Destination } from "@/lib/settings/pages";
import { Button } from "@letterdesk/ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from "@letterdesk/ui/components/dialog";

import { SettingsContent } from "./content";
import { SettingsNav } from "./navigation";

type Props = {
  owner: boolean;
  client: SettingsClient;
  target: Destination;
  close: () => void;
};

class PanelBoundary extends Component<{ children: React.ReactNode }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override render() {
    if (this.state.failed) {
      return (
        <div role="alert" className="p-8">
          <p>Couldn’t display these settings.</p>
          <Button
            className="mt-4"
            onClick={() => this.setState({ failed: false })}
          >
            Try again
          </Button>
        </div>
      );
    }

    return this.props.children;
  }
}

export default function SettingsDialog({
  client,
  target,
  close,
  owner,
}: Props) {
  const { section } = target;
  const query = useQuery({
    queryKey: ["settings", section],
    queryFn: ({ signal }) => client.section(section, { signal }),
    // Reopening a dialog must recheck the session and current permissions.
    gcTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: false,
    retry: false,
  });

  function onOpenChange(open: boolean) {
    if (!open && !document.querySelector("dialog:modal")) {
      close();
    }
  }

  const forbidden =
    query.error && "status" in query.error && query.error.status === 403;

  const channel = target.section === "channels" ? target.channel : undefined;

  return (
    <Dialog open onOpenChange={onOpenChange}>
      <DialogContent className="flex h-dvh w-full flex-col overflow-hidden md:h-[min(84dvh,48rem)] md:w-[min(92vw,68rem)] md:flex-row md:rounded-xl md:border md:border-input">
        <DialogTitle className="sr-only">Settings</DialogTitle>
        <SettingsNav active={section} owner={query.data?.owner ?? owner} />
        {query.isError ? (
          <div className="p-8" role="alert">
            <p>
              {forbidden
                ? "You don’t have access to these settings."
                : "Couldn’t load settings. Check your connection."}
            </p>
            <Button className="mt-4" onClick={() => void query.refetch()}>
              Try again
            </Button>
          </div>
        ) : query.data && query.isFetchedAfterMount ? (
          <SettingsScope value={query.data.scope}>
            <PanelBoundary key={channel ?? section}>
              <Suspense fallback={<PanelPlaceholder />}>
                <SettingsContent
                  client={client}
                  target={target}
                  panel={query.data.panel}
                />
              </Suspense>
            </PanelBoundary>
          </SettingsScope>
        ) : (
          <PanelPlaceholder />
        )}
        <DialogClose
          aria-label="Close settings"
          className="absolute top-3 right-3 rounded-md p-2 text-muted-foreground hover:bg-selected hover:text-foreground"
        >
          <X size={18} />
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}
