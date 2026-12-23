"use client";

import { Select as Primitive } from "@base-ui/react/select";
import { Check, ChevronDown, ChevronUp } from "lucide-react";

import { cn } from "../lib/utils";

type SelectProps<Value extends string> = {
  "aria-label": string;
  className?: string;
  disabled?: boolean;
  id?: string;
  name?: string;
  placeholder?: string;
  items: ReadonlyArray<{ value: Value; label: string }>;
  value: Value | null;
  onValueChange: (value: Value) => void;
};

export function Select<const Value extends string>({
  "aria-label": label,
  className,
  disabled,
  id,
  name,
  placeholder,
  items,
  value,
  onValueChange,
}: SelectProps<Value>) {
  return (
    <Primitive.Root<Value>
      disabled={disabled}
      name={name}
      items={items}
      value={value}
      onValueChange={(next) => {
        if (next !== null) {
          onValueChange(next);
        }
      }}
    >
      <Primitive.Trigger
        id={id}
        aria-label={label}
        data-slot="select-trigger"
        className={cn(
          "flex h-9 w-fit min-w-0 items-center justify-between gap-2 rounded-md border border-input bg-elevated px-3 text-foreground outline-none hover:border-ring/50 focus-visible:border-ring focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-popup-open:border-ring motion-safe:transition-colors pointer-coarse:min-h-11",
          className,
        )}
      >
        <Primitive.Value
          data-slot="select-value"
          className="truncate text-left text-ui"
          placeholder={placeholder}
        />
        <Primitive.Icon
          render={
            <ChevronDown className="size-4 shrink-0 text-muted-foreground" />
          }
        />
      </Primitive.Trigger>
      <Primitive.Portal>
        <Primitive.Positioner
          align="start"
          alignItemWithTrigger={false}
          sideOffset={4}
          className="isolate z-50"
        >
          <Primitive.Popup
            data-slot="select-content"
            className="max-h-(--available-height) w-max max-w-[min(24rem,var(--available-width))] min-w-(--anchor-width) origin-(--transform-origin) overflow-hidden rounded-lg border border-input bg-elevated text-ui text-foreground shadow-lg outline-none transition-[opacity,scale] duration-100 data-starting-style:scale-95 data-starting-style:opacity-0 data-ending-style:opacity-0 motion-reduce:transition-none"
          >
            <Primitive.ScrollUpArrow className="top-0 z-10 flex justify-center bg-elevated py-1">
              <ChevronUp className="size-4" />
            </Primitive.ScrollUpArrow>
            <Primitive.List className="max-h-[min(20rem,var(--available-height))] overflow-y-auto overscroll-contain p-1">
              {items.map((item) => (
                <Primitive.Item
                  key={item.value}
                  value={item.value}
                  data-slot="select-item"
                  className="relative flex cursor-default items-center rounded-md py-1.5 pr-8 pl-2 outline-none select-none data-highlighted:bg-selected pointer-coarse:min-h-11"
                >
                  <Primitive.ItemText className="min-w-0 wrap-anywhere">
                    {item.label}
                  </Primitive.ItemText>
                  <Primitive.ItemIndicator className="absolute right-2 text-identity">
                    <Check className="size-4" />
                  </Primitive.ItemIndicator>
                </Primitive.Item>
              ))}
            </Primitive.List>
            <Primitive.ScrollDownArrow className="bottom-0 z-10 flex justify-center bg-elevated py-1">
              <ChevronDown className="size-4" />
            </Primitive.ScrollDownArrow>
          </Primitive.Popup>
        </Primitive.Positioner>
      </Primitive.Portal>
    </Primitive.Root>
  );
}
