import Link from "next/link";
import { useState } from "react";
import { Popover } from "@base-ui/react/popover";
import { Check, ListFilter, Inbox, Mail, Search, Settings } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { cn } from "@letterdesk/ui/lib/utils";

export function ConnectionPicker({
  connections,
  value,
  onChange,
  demo,
}: {
  connections: string[];
  value: string;
  onChange: (value: string) => void;
  demo: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [query, search] = useState("");
  const matches = connections.filter((address) =>
    ("resend " + address.toLowerCase()).includes(query.trim().toLowerCase()),
  );
  function choose(address: string) {
    onChange(address);
    setOpen(false);
  }
  const item =
    "flex w-full min-h-9 items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left text-ui text-body hover:bg-muted focus-visible:-outline-offset-2 aria-pressed:bg-selected pointer-coarse:min-h-11";
  return (
    <Popover.Root
      open={open}
      onOpenChange={(v) => {
        setOpen(v);
        search("");
      }}
    >
      <Popover.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Filter by connection"
            title="Filter by connection"
            className={cn(
              "aria-expanded:bg-selected",
              value && "bg-identity/10 text-identity",
            )}
          />
        }
      >
        <ListFilter />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          sideOffset={6}
          align="end"
          collisionPadding={8}
          className="z-50"
        >
          <Popover.Popup
            initialFocus={true}
            className="w-80 max-w-[calc(100vw-1rem)] rounded-xl border border-input bg-elevated p-2 shadow-lg"
          >
            <Popover.Title className="sr-only">
              Filter by connection
            </Popover.Title>
            <label className="mb-2 flex h-9 items-center gap-2 rounded-lg border border-input bg-panel px-2.5 text-muted-foreground focus-within:border-ring/60 focus-within:text-body pointer-coarse:h-11">
              <Search size={16} aria-hidden />
              <input
                type="search"
                aria-label="Search connections"
                placeholder="Search connections"
                value={query}
                onChange={(e) => search(e.target.value)}
                className="h-full min-w-0 flex-1 bg-transparent text-foreground outline-none placeholder:text-muted-foreground md:text-ui"
              />
            </label>
            <div className="max-h-[45dvh] overflow-y-auto">
              <button
                className={item}
                aria-pressed={!value}
                onClick={() => choose("")}
              >
                <Inbox size={16} />
                All connections
                {!value && (
                  <Check size={15} className="ml-auto text-identity" />
                )}
              </button>
              {matches.length > 0 && (
                <div className="px-2.5 pt-3 pb-1 text-xs font-medium text-muted-foreground">
                  Resend
                </div>
              )}
              {matches.map((address) => (
                <button
                  key={address}
                  aria-label={`Resend ${address}`}
                  className={item}
                  aria-pressed={value === address}
                  onClick={() => choose(address)}
                >
                  <Mail size={16} className="shrink-0 text-identity" />
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {address}
                  </span>
                  {value === address && (
                    <Check size={15} className="shrink-0 text-identity" />
                  )}
                </button>
              ))}
              {!matches.length && (
                <p role="status" className="p-2 text-ui text-muted-foreground">
                  No matching connections
                </p>
              )}
            </div>
            {!demo && (
              <div className="mt-2 border-t pt-2">
                <Link
                  prefetch={false}
                  href="/settings/connectors"
                  className={item}
                >
                  <Settings size={16} className="text-muted-foreground" />
                  Manage connections
                </Link>
              </div>
            )}
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}
