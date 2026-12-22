"use client";

import { useState, useTransition } from "react";
import { Menu } from "@base-ui/react/menu";
import { Popover } from "@base-ui/react/popover";
import { Check, ChevronDown, SquareMenu, Tag } from "lucide-react";
import { Button } from "@letterdesk/ui/components/button";
import { editDecision } from "@/app/decision-actions";
import {
  type Catalog,
  type Field,
  display,
  fields,
  labels,
  levels,
} from "@/lib/decisions/types";

type Props = { catalog: Catalog; thread: string };

export function PriorityIcon({
  level,
  label,
}: {
  level: string;
  label: string;
}) {
  const count = levels.findIndex((value) => value === level) + 1;
  if (!count && level !== "none") return null;

  return (
    <svg
      role="img"
      aria-label={label}
      viewBox="0 0 16 16"
      className="size-4 shrink-0 text-muted-foreground"
      fill="currentColor"
    >
      <title>{label}</title>
      {level === "none" && (
        <path
          d="M1 8h2.5M6.75 8h2.5M12.5 8H15"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
      )}
      {level === "urgent" && (
        <path
          fillRule="evenodd"
          d="M3 1h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V3a2 2 0 0 1 2-2ZM7 3.5h2L8.7 9H7.3ZM7 11.5a1 1 0 1 0 2 0 1 1 0 1 0-2 0Z"
        />
      )}
      {count > 0 &&
        level !== "urgent" &&
        [6, 9, 12].map((height, index) => (
          <rect
            key={height}
            x={1.5 + index * 5}
            y={14 - height}
            width={3}
            height={height}
            rx={1}
            opacity={index < count ? 1 : 0.28}
          />
        ))}
    </svg>
  );
}

export function DecisionBadges({ catalog, thread }: Props) {
  const data = catalog.records[thread]?.data;
  if (!data) return null;

  const tag = catalog.tags.find((item) => item.id === data.topic?.value);
  const priority = data.priority?.value;
  const hasSuggestions = fields.some((field) => data[field]?.suggestion);
  if (!tag && !priority && !hasSuggestions) return null;

  return (
    <span className="mt-2 flex min-w-0 max-w-full items-center gap-1.5 text-[11px] font-medium">
      {tag && (
        <span
          className="h-5 min-w-0 truncate rounded-md border px-1.5 leading-[18px] text-foreground"
          title={tag.name}
          style={{
            backgroundColor: tag.color + "24",
            borderColor: tag.color + "85",
          }}
        >
          {tag.name}
        </span>
      )}
      {priority && (
        <span className="grid size-5 shrink-0 place-items-center rounded-md border border-input bg-foreground/5 [&_svg]:size-3.5 [&_svg]:text-body">
          <PriorityIcon
            level={priority}
            label={display(catalog, "priority", priority) + " priority"}
          />
        </span>
      )}
      {hasSuggestions && (
        <span className="shrink-0 text-identity">Review suggestions</span>
      )}
    </span>
  );
}

export function ThreadDecisions({
  catalog,
  thread,
  refresh,
  settle,
}: Props & { refresh?: () => void; settle: () => void }) {
  const [busy, start] = useTransition();
  const [notice, setNotice] = useState("");
  const record = catalog.records[thread];
  const data = record?.data ?? {};

  function edit(
    field: Field,
    action: "set" | "dismiss" | "accept" | "reset",
    value: string | null = null,
  ) {
    if (field === "settle" && action === "accept") {
      settle();
      return;
    }
    start(async () => {
      try {
        const saved = await editDecision({
          thread,
          field,
          action,
          value,
          version: record?.version ?? null,
        });
        setNotice(saved ? "" : "Thread changed. Review the latest values.");
        refresh?.();
      } catch {
        setNotice("Could not save. Try again.");
      }
    });
  }

  return (
    <Popover.Root modal={false}>
      <Popover.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            title="Conversation details"
            aria-label="Conversation details"
            className="aria-expanded:bg-selected aria-expanded:text-foreground"
          />
        }
      >
        <SquareMenu />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Positioner
          side="bottom"
          align="end"
          sideOffset={12}
          collisionPadding={8}
          className="z-40"
        >
          <Popover.Popup className="conversation-details max-h-[var(--available-height)] w-72 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-2xl border border-input bg-elevated p-1.5 text-ui text-body shadow-xl outline-none">
            <Popover.Title className="sr-only">
              Conversation details
            </Popover.Title>
            {fields.map((field) => {
              const item = data[field];
              const suggestion = item?.suggestion;
              if (field === "settle" && !suggestion) return null;

              return (
                <div key={field} className="border-b last-of-type:border-0">
                  {field !== "settle" && (
                    <ValuePicker
                      field={field}
                      catalog={catalog}
                      value={item?.value}
                      manual={item?.by === "manual"}
                      busy={busy}
                      choose={(value) => edit(field, "set", value)}
                      reset={() => edit(field, "reset")}
                    />
                  )}
                  {suggestion && (
                    <>
                      <Button
                        disabled={busy}
                        variant="outline"
                        onClick={() => edit(field, "accept")}
                      >
                        {field !== "settle" && "Apply "}
                        {display(catalog, field, suggestion.value)}
                      </Button>
                      <Button
                        variant="ghost"
                        disabled={busy}
                        onClick={() => edit(field, "dismiss")}
                      >
                        Dismiss
                      </Button>
                    </>
                  )}
                </div>
              );
            })}
            <p role="status" className="text-xs not-empty:p-2">
              {notice}
            </p>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  );
}

export function priorityOptions(catalog: Catalog) {
  return ["none", ...levels.toReversed()].map((value) => {
    const label = display(catalog, "priority", value === "none" ? null : value);
    return {
      value,
      label,
      icon: <PriorityIcon level={value} label={label} />,
    };
  });
}

function ValuePicker({
  field,
  catalog,
  value,
  manual,
  busy,
  choose,
  reset,
}: {
  field: "topic" | "priority";
  catalog: Catalog;
  value?: string | null;
  manual: boolean;
  busy: boolean;
  choose: (value: string | null) => void;
  reset: () => void;
}) {
  const [open, setOpen] = useState(false);
  const priority = field === "priority";
  const label = labels[field];
  const options = priority
    ? priorityOptions(catalog)
    : [
        { value: "none", label: "Unclassified", icon: <Tag size={16} /> },
        ...catalog.tags
          .filter((tag) => !tag.archived || tag.id === value)
          .map((tag) => ({
            value: tag.id,
            label: tag.name,
            icon: (
              <span
                className="size-3 rounded-full"
                style={{ backgroundColor: tag.color }}
              />
            ),
          })),
      ];
  const current = options.find((option) => option.value === (value ?? "none"));

  function select(next: string) {
    setOpen(false);
    if (busy) return;
    choose(next === "none" ? null : next);
  }

  return (
    <Menu.Root open={open} onOpenChange={setOpen} modal={false}>
      <Menu.Trigger
        aria-label={label + ", " + current?.label}
        disabled={busy}
        className="flex min-h-11 w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left hover:bg-selected aria-expanded:bg-selected"
      >
        <span
          aria-hidden
          className="grid size-4 shrink-0 place-items-center text-muted-foreground"
        >
          {current?.icon}
        </span>
        <span className="text-muted-foreground">{label}</span>
        <span className="ml-auto truncate font-medium text-foreground">
          {current?.label}
        </span>
        <ChevronDown size={14} className="shrink-0 text-muted-foreground" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-50"
        >
          <Menu.Popup
            className="max-h-[min(60dvh,var(--available-height))] w-64 max-w-[calc(100vw-1rem)] overflow-y-auto rounded-xl border border-input bg-elevated p-1.5 text-ui text-body shadow-xl outline-none"
            onKeyDown={(event) => {
              if (!priority || event.metaKey || event.ctrlKey || event.altKey)
                return;
              if (!/^[0-4]$/.test(event.key)) return;
              event.preventDefault();
              select(options[Number(event.key)].value);
            }}
          >
            <Menu.RadioGroup value={value ?? "none"} onValueChange={select}>
              {options.map((option, index) => (
                <Menu.RadioItem
                  key={option.value}
                  value={option.value}
                  label={option.label}
                  closeOnClick
                  className="flex min-h-[34px] cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 outline-none data-highlighted:bg-selected pointer-coarse:min-h-10"
                >
                  <span
                    aria-hidden
                    className="grid size-4 shrink-0 place-items-center"
                  >
                    {option.icon}
                  </span>
                  <span className="min-w-0 flex-1 wrap-anywhere">
                    {option.label}
                  </span>
                  <Menu.RadioItemIndicator>
                    <Check size={14} />
                  </Menu.RadioItemIndicator>
                  {priority && (
                    <kbd aria-hidden className="text-xs text-muted-foreground">
                      {index}
                    </kbd>
                  )}
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
            {manual && (
              <>
                <Menu.Separator className="my-1 border-t" />
                <Menu.Item
                  onClick={reset}
                  className="rounded-md p-2 text-muted-foreground outline-none data-highlighted:bg-selected"
                >
                  Restore automation
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
