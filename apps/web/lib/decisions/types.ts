import type { Policy } from "./policy";

export const fields = ["topic", "priority", "settle"] as const;
export type Field = (typeof fields)[number];

export const labels = {
  topic: "Category",
  priority: "Priority",
  settle: "Settlement",
};

export const levels = ["low", "normal", "high", "urgent"] as const;

export function priorityIndex(value?: string | null) {
  const ordered: ReadonlyArray<string> = levels;

  return ordered.indexOf(value ?? "");
}

export type Value = { value: string | null; by: "manual" | "ai" };
export type Metadata = Partial<
  Record<Field, Partial<Value> & { suggestion?: Value }>
>;

export type Catalog = {
  tags: Array<
    Pick<Policy["tags"][number], "id" | "name" | "color" | "archived">
  >;
  records: Record<string, { version: string; data: Metadata }>;
};

export function display(catalog: Catalog, field: Field, id?: string | null) {
  if (field === "settle") {
    return "Settle now";
  }

  if (field === "priority") {
    if (!id) {
      return "No priority";
    }

    return id === "normal" ? "Medium" : id[0].toUpperCase() + id.slice(1);
  }

  if (!id) {
    return "Unclassified";
  }

  return catalog.tags.find((item) => item.id === id)?.name ?? "Unavailable";
}

export type InboxFilters = Partial<
  Record<"channel" | "status" | "priority" | "topic", string>
>;

export function matchesFilters(
  filters: InboxFilters,
  channel: string,
  settled: boolean,
  data?: Metadata,
) {
  if (filters.channel && filters.channel !== channel) {
    return false;
  }

  if (filters.status && filters.status !== (settled ? "settled" : "open")) {
    return false;
  }

  if (filters.topic && filters.topic !== (data?.topic?.value ?? "none")) {
    return false;
  }

  if (
    filters.priority &&
    filters.priority !== (data?.priority?.value ?? "none")
  ) {
    return false;
  }

  return true;
}
