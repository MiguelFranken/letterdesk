"use client";

import { useState, useTransition } from "react";
import { ChevronDown, Tags } from "lucide-react";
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

export function DecisionBadges({ catalog, thread }: Props) {
  const data = catalog.records[thread]?.data;
  if (!data) return null;
  const hasSuggestions = fields.some((field) => data[field]?.suggestion);

  return (
    <span className="flex min-w-0 flex-wrap items-center gap-1 text-xs">
      {fields.map((field) => {
        const item = data[field];
        if (!item?.value) return null;
        const tag = catalog.tags.find((tag) => tag.id === item.value);
        const urgent = field === "priority" && item.value === "urgent";
        return (
          <span
            key={field}
            className="max-w-36 truncate rounded bg-selected px-1.5 py-0.5"
            title={labels[field] + " · " + item.by}
          >
            {tag && (
              <span
                className="mr-1 inline-block size-2 rounded-full"
                style={{ backgroundColor: tag.color }}
              />
            )}
            {urgent && "! "}
            {display(catalog, field, item.value)}
            {item.by === "ai" && (
              <span className="text-muted-foreground"> · AI</span>
            )}
          </span>
        );
      })}
      {hasSuggestions && (
        <span className="text-identity">Review suggestions</span>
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
    <details className="group max-h-[45%] shrink-0 overflow-y-auto border-b text-xs">
      <summary className="flex cursor-pointer items-center gap-2 px-4 py-2 hover:bg-muted">
        <Tags size={14} className="shrink-0" />
        <span>Details</span>
        <DecisionBadges catalog={catalog} thread={thread} />
        <ChevronDown
          size={14}
          className="ml-auto shrink-0 group-open:rotate-180"
        />
      </summary>
      <fieldset disabled={busy} className="space-y-2 bg-panel px-4 py-3">
        {fields.map((field) => {
          const item = data[field];
          const suggestion = item?.suggestion;
          if (field === "settle" && !suggestion) return null;

          const options = optionsFor(catalog, field);
          return (
            <div key={field} className="flex flex-wrap items-center gap-2">
              <span className="w-28 text-muted-foreground">
                {labels[field]}
              </span>
              {field !== "settle" && (
                <select
                  aria-label={labels[field]}
                  value={item?.value ?? ""}
                  className="max-w-52 rounded-md border bg-background p-1.5 text-ui"
                  onChange={(event) =>
                    edit(field, "set", event.target.value || null)
                  }
                >
                  <option value="">{display(catalog, field)}</option>
                  {options.map((option) => (
                    <option
                      key={option.id}
                      value={option.id}
                      disabled={option.archived}
                    >
                      {option.name}
                    </option>
                  ))}
                </select>
              )}
              {item?.by === "manual" && (
                <Button variant="ghost" onClick={() => edit(field, "reset")}>
                  Restore automation
                </Button>
              )}
              {suggestion && (
                <>
                  <Button
                    variant="outline"
                    onClick={() => edit(field, "accept")}
                  >
                    {field !== "settle" && "Apply "}
                    {display(catalog, field, suggestion.value)}
                  </Button>
                  <Button
                    variant="ghost"
                    onClick={() => edit(field, "dismiss")}
                  >
                    Dismiss
                  </Button>
                </>
              )}
            </div>
          );
        })}
        <p role="status">{notice}</p>
      </fieldset>
    </details>
  );
}

function optionsFor(
  catalog: Catalog,
  field: Field,
): { id: string; name: string; archived?: boolean }[] {
  if (field === "topic") return catalog.tags;
  if (field === "team") return catalog.teams;
  return levels.map((id) => ({ id, name: display(catalog, field, id) }));
}

export function DecisionFilter({
  catalog,
  value,
  change,
}: {
  catalog: Catalog;
  value: string;
  change: (filter: string) => void;
}) {
  return (
    <select
      className="mx-4 mb-2 rounded-md border bg-panel p-1.5 text-xs"
      aria-label="Filter conversations"
      value={value}
      onChange={(event) => change(event.target.value)}
    >
      <option value="">All conversations</option>
      <option value="mine">My team</option>
      {(["topic", "priority", "team"] as const).map((field) => (
        <optgroup key={field} label={labels[field]}>
          {field !== "priority" && (
            <option value={field + ":"}>{display(catalog, field)}</option>
          )}
          {optionsFor(catalog, field).map((option) => (
            <option key={option.id} value={field + ":" + option.id}>
              {option.name}
            </option>
          ))}
        </optgroup>
      ))}
    </select>
  );
}
