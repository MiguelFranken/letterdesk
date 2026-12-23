import {
  X,
  SquareMenu,
  MessageCircle,
  PanelLeftOpen,
  MousePointer2,
  RotateCcw,
  ArrowLeft,
  Webhook,
  Forward,
  Check,
  Mail,
} from "lucide-react";
import { useEffect, useState } from "react";

import type { Mode } from "@/lib/channels/catalog";
import { Button } from "@letterdesk/ui/components/button";
import { IconButton } from "@letterdesk/ui/components/icon-button";

import { SettlementTimer } from "./settlement-timer";

const channels = {
  instagram: { name: "Instagram", icon: MessageCircle },
  webhook: { name: "Resend webhook", icon: Webhook },
  bridge: { name: "Forwarding bridge", icon: Forward },
  manual: { name: "Manual import", icon: Mail },
};

export function ConversationBar({
  details,
  agent,
  toggleAgent,
  openSidebar,
  deadline,
  cancel,
  settled,
  changeState,
  busy,
  channel,
  back,
}: {
  details?: React.ReactNode;
  agent: boolean;
  toggleAgent: () => void;
  openSidebar?: () => void;
  deadline?: string;
  cancel: () => void;
  settled: boolean;
  changeState: () => void;
  busy: boolean;
  channel?: Mode | "instagram";
  back: () => void;
}) {
  const { name, icon: ChannelIcon } = channel
    ? channels[channel]
    : { name: "Email", icon: Mail };

  const [showDetails, setShowDetails] = useState(false);

  useEffect(() => {
    if (!showDetails) {
      return;
    }

    function close(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) {
        return;
      }

      if (document.querySelector('[role="menu"]')) {
        return;
      }

      setShowDetails(false);
      document.getElementById("details-trigger")?.focus();
    }

    window.addEventListener("keydown", close);

    return () => window.removeEventListener("keydown", close);
  }, [showDetails]);

  return (
    <>
      <header className="flex min-h-toolbar shrink-0 items-center gap-0 border-b px-1 sm:gap-1 md:px-3 lg:gap-2">
        <IconButton
          label="Back"
          icon={ArrowLeft}
          onClick={back}
          className="md:hidden"
        />
        {openSidebar && (
          <IconButton
            icon={PanelLeftOpen}
            label="Open sidebar"
            className="hidden md:inline-flex"
            onClick={openSidebar}
          />
        )}
        <div
          className="mr-auto flex min-w-0 items-center gap-2 px-1 text-body"
          title={name}
        >
          <ChannelIcon
            aria-hidden
            size={16}
            className="shrink-0 text-muted-foreground"
          />
          <span className="truncate font-medium">{name}</span>
        </div>
        <Button variant="ghost" onClick={changeState} disabled={busy}>
          {settled ? <RotateCcw /> : <Check />}
          {settled ? "Reopen" : "Settle"}
          {!settled && deadline && <SettlementTimer deadline={deadline} />}
        </Button>
        {!settled && deadline && (
          <Button
            variant="ghost"
            size="icon"
            aria-label="Cancel automatic settlement"
            title="Keep open"
            onClick={cancel}
            disabled={busy}
          >
            <X />
          </Button>
        )}
        <Button
          id="agent-trigger"
          aria-label="Agent"
          className="max-sm:size-11 max-sm:px-0"
          aria-expanded={agent}
          aria-controls="draft-panel"
          variant="ghost"
          onClick={toggleAgent}
        >
          <MousePointer2 />
          <span className="max-sm:hidden">Agent</span>
        </Button>
        {details && (
          <Button
            id="details-trigger"
            aria-label="Conversation details"
            aria-controls="conversation-details"
            aria-expanded={showDetails}
            title="Conversation details"
            variant="ghost"
            size="icon"
            className="aria-expanded:bg-selected aria-expanded:text-foreground"
            onClick={() => setShowDetails(!showDetails)}
          >
            <SquareMenu />
          </Button>
        )}
      </header>
      {details && (
        <div className="conversation-details" inert={!showDetails}>
          {details}
        </div>
      )}
    </>
  );
}
