import {
  X,
  SquareMenu,
  PanelLeftOpen,
  MousePointer2,
  RotateCcw,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Check,
  Mail,
} from "lucide-react";
import { useEffect, useState } from "react";

import { Button } from "@letterdesk/ui/components/button";
import { IconButton } from "@letterdesk/ui/components/icon-button";
import { cn } from "@letterdesk/ui/lib/utils";

import { SettlementTimer } from "./settlement-timer";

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
  position,
  total,
  move,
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
  position: number;
  total: number;
  move: (step: number) => void;
  back: () => void;
}) {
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
        <Mail
          aria-hidden
          size={16}
          className="hidden text-muted-foreground md:block"
        />
        <span
          className={cn("hidden font-medium text-body", !agent && "lg:inline")}
        >
          Conversation
        </span>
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
        <span className="ml-auto mr-1 max-sm:sr-only font-mono text-xs text-muted-foreground">
          {position + 1} / {total}
        </span>
        <div className="ml-auto flex max-[410px]:[&_button]:w-8 sm:ml-0">
          <IconButton
            label="Previous conversation"
            onClick={() => move(-1)}
            disabled={position <= 0}
            icon={ChevronUp}
          />
          <IconButton
            label="Next conversation"
            onClick={() => move(1)}
            disabled={position >= total - 1}
            icon={ChevronDown}
          />
        </div>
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
      {showDetails && details}
    </>
  );
}
