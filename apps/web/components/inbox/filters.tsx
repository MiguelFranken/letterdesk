import { Menu } from "@base-ui/react/menu";
import {
  ChartNoAxesColumnIncreasing,
  Check,
  ChevronRight,
  CircleCheck,
  CircleDashed,
  Inbox,
  ListFilter,
  Mail,
  Settings,
  Tag,
  X,
} from "lucide-react";

import { useSettings } from "@/hooks/use-settings";
import type { Catalog, InboxFilters } from "@/lib/decisions/types";
import { displayAddress } from "@/lib/inbox/mail";
import { Button } from "@letterdesk/ui/components/button";
import { cn } from "@letterdesk/ui/lib/utils";

import { priorityOptions } from "../conversation/thread-decisions";

type Props = {
  names?: Record<string, string>;
  filters: InboxFilters;
  catalog?: Catalog;
  onChange: (filters: InboxFilters) => void;
};

type Option = { value: string; label: string; icon?: React.ReactNode };
type Group = {
  field: keyof InboxFilters;
  name: string;
  icon: React.ReactNode;
  options: Array<Option>;
};

const row =
  "flex min-h-[34px] cursor-default items-center gap-2.5 rounded-md px-2.5 py-1.5 text-ui outline-none data-highlighted:bg-selected data-popup-open:bg-selected pointer-coarse:min-h-10";

const panel =
  "rounded-xl border border-input bg-elevated p-1.5 text-body shadow-lg outline-none";

function groups(
  channels: Array<string>,
  catalog?: Catalog,
  names?: Record<string, string>,
): Array<Group> {
  const result: Array<Group> = [
    {
      field: "status",
      name: "Status",
      icon: <CircleDashed size={16} />,
      options: [
        { value: "open", label: "Open", icon: <Inbox size={16} /> },
        { value: "settled", label: "Settled", icon: <CircleCheck size={16} /> },
      ],
    },
    {
      field: "channel",
      name: "Channel",
      icon: <Mail size={16} />,
      options: channels.map((address) => ({
        value: address,
        label: displayAddress(address, names),
      })),
    },
  ];

  if (!catalog) {
    return result;
  }

  result.push(
    {
      field: "priority",
      name: "Priority",
      icon: <ChartNoAxesColumnIncreasing size={16} />,
      options: priorityOptions(catalog),
    },
    {
      field: "topic",
      name: "Category",
      icon: <Tag size={16} />,
      options: [
        ...catalog.tags.map((tag) => ({
          value: tag.id,
          label: tag.archived ? tag.name + " (archived)" : tag.name,
          icon: (
            <span
              className="size-3 rounded-full"
              style={{ backgroundColor: tag.color }}
            />
          ),
        })),
        { value: "none", label: "Unclassified" },
      ],
    },
  );

  return result;
}

function FilterGroup({
  group,
  filters,
  onChange,
  demo,
}: Props & { group: Group; demo: boolean }) {
  const { field, name, icon, options } = group;
  const selected = filters[field];
  const openSettings = useSettings();
  const searchable = field === "channel" || options.length > 10;
  const submenu = (
    <Menu.SubmenuRoot>
      <Menu.SubmenuTrigger openOnHover className={row}>
        <span className="text-muted-foreground">{icon}</span>
        {name}
        <span className="ml-auto flex items-center gap-1">
          {selected && <span className="size-1.5 rounded-full bg-identity" />}
          <ChevronRight className="text-muted-foreground" size={14} />
        </span>
      </Menu.SubmenuTrigger>
      <Menu.Portal>
        <Menu.Positioner
          side="right"
          align="start"
          sideOffset={6}
          collisionPadding={8}
          className="z-50"
        >
          <Menu.Popup className={cn(panel, "w-56 max-w-[calc(100vw-1rem)]")}>
            {searchable && (
              <Menu.Input
                aria-label={"Search " + name.toLowerCase()}
                placeholder="Search…"
                className="mb-1 w-full border-b bg-transparent px-2 py-1 text-ui outline-none"
              />
            )}
            <Menu.List className="max-h-[min(50dvh,22rem)] overflow-y-auto overscroll-contain">
              <Menu.RadioGroup
                value={selected ?? ""}
                onValueChange={(value) =>
                  onChange({ ...filters, [field]: value })
                }
              >
                {options.map((option) => (
                  <Menu.RadioItem
                    key={option.value}
                    label={option.label}
                    value={option.value}
                    closeOnClick
                    className={row}
                  >
                    {option.icon && (
                      <span aria-hidden className="shrink-0">
                        {option.icon}
                      </span>
                    )}
                    <span className="min-w-0 flex-1 wrap-anywhere">
                      {option.label}
                    </span>
                    <Menu.RadioItemIndicator>
                      <Check size={15} className="text-identity" />
                    </Menu.RadioItemIndicator>
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.List>
            {searchable && (
              <Menu.Empty className="p-2 text-ui text-muted-foreground">
                No matches
              </Menu.Empty>
            )}
            {field === "channel" && !demo && (
              <>
                <Menu.Separator className="my-1 border-t" />
                <Menu.Item
                  onClick={() => openSettings({ section: "channels" })}
                  className={row}
                >
                  <Settings size={16} /> Manage channels
                </Menu.Item>
              </>
            )}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.SubmenuRoot>
  );

  return searchable ? (
    <Menu.FilterProvider>{submenu}</Menu.FilterProvider>
  ) : (
    submenu
  );
}

export function FilterMenu({
  channels,
  demo,
  ...props
}: Props & { channels: Array<string>; demo: boolean }) {
  const active = Object.values(props.filters).some(Boolean);

  return (
    <Menu.Root>
      <Menu.Trigger
        render={
          <Button
            variant="ghost"
            size="icon"
            aria-label="Filter conversations"
            title="Filter conversations"
            className={cn(
              "aria-expanded:bg-selected",
              active && "bg-identity/10 text-identity",
            )}
          />
        }
      >
        <ListFilter />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner
          sideOffset={6}
          align="end"
          collisionPadding={8}
          className="z-50"
        >
          <Menu.Popup className={cn(panel, "w-[200px] whitespace-nowrap")}>
            {groups(channels, props.catalog, props.names).map((group) => (
              <FilterGroup
                key={group.field}
                group={group}
                demo={demo}
                {...props}
              />
            ))}
            <Menu.Separator className="my-1 border-t" />
            <Menu.Item className={row} onClick={() => props.onChange({})}>
              <Inbox size={16} /> All conversations
              {!active && <Check size={14} className="ml-auto text-identity" />}
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function FilterChips({ filters, catalog, names, onChange }: Props) {
  if (!Object.values(filters).some(Boolean)) {
    return null;
  }

  return (
    <div className="mx-4 mb-2 flex flex-wrap gap-1">
      {groups(filters.channel ? [filters.channel] : [], catalog, names).map(
        ({ field, name, options }) => {
          const value = filters[field];
          if (!value) {
            return null;
          }

          const label =
            options.find((option) => option.value === value)?.label ?? value;

          return (
            <button
              key={field}
              type="button"
              aria-label={"Clear " + name + " filter " + label}
              onClick={() => onChange({ ...filters, [field]: undefined })}
              className="flex min-w-0 max-w-full items-center gap-1 rounded-md bg-identity/10 px-2 py-1 text-xs text-identity"
            >
              <span className="truncate">{label}</span>
              <X size={12} className="shrink-0" />
            </button>
          );
        },
      )}
    </div>
  );
}
