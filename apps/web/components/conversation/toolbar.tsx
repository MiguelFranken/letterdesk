import {
  X,
  SquareMenu,
  MessageCircle,
  PanelLeftOpen,
  Bot,
  RotateCcw,
  ArrowLeft,
  Webhook,
  Check,
  Mail,
} from "lucide-react";
import { useEffect, useState } from "react";

import { catalog } from "@/lib/channels/catalog";
import { Button } from "@letterdesk/ui/components/button";
import { IconButton } from "@letterdesk/ui/components/icon-button";

import { SettlementTimer } from "./settlement-timer";

const icons = { instagram: MessageCircle, webhook: Webhook, resend: Mail };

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
  displayName,
  contact,
  subject,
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
  channel?: keyof typeof icons;
  displayName?: string | null;
  contact: string;
  subject: string;
  back: () => void;
}) {
  const ChannelIcon = channel ? icons[channel] : Mail;
  const name =
    displayName || catalog.find((item) => item.id === channel)?.name || "Email";

  const stateLabel = settled ? "Reopen" : "Settle";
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
      <header className="relative z-10 flex min-h-toolbar shrink-0 bg-background/70 backdrop-blur-md items-center gap-0.5 border-b px-1 md:px-3">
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
          className="mr-auto flex min-w-0 items-center gap-1 sm:gap-2 px-1 text-body"
          title={[name, contact, subject].join(" • ")}
        >
          <ChannelIcon
            aria-hidden
            size={16}
            className="shrink-0 text-muted-foreground"
          />
          <span className="max-w-[30%] truncate font-medium">{name}</span>
          <span aria-hidden className="text-meta text-muted-foreground">
            •
          </span>
          <span className="truncate font-medium">{contact}</span>
          <span aria-hidden className="text-meta text-muted-foreground">
            •
          </span>
          <h2 id="subject" tabIndex={-1} className="truncate text-subject">
            {subject}
          </h2>
        </div>
        <IconButton
          label={stateLabel}
          icon={settled ? RotateCcw : Check}
          onClick={changeState}
          disabled={busy}
        />
        {!settled && deadline && <SettlementTimer deadline={deadline} />}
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
        <IconButton
          id="agent-trigger"
          label="Agent"
          icon={Bot}
          className="aria-expanded:bg-selected aria-expanded:text-foreground"
          aria-expanded={agent}
          aria-controls="draft-panel"
          onClick={toggleAgent}
        />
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
        <div
          className="conversation-details inert:translate-x-8 inert:opacity-0 motion-safe:transition-[translate,opacity,display] motion-safe:transition-discrete starting:translate-x-8 starting:opacity-0"
          inert={!showDetails}
        >
          {details}
        </div>
      )}
    </>
  );
}
