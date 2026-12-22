import type { Policy } from "./policy";

export const fields = ["topic", "priority", "team", "settle"] as const;
export type Field = (typeof fields)[number];

export const labels = {
  topic: "Topic",
  priority: "Priority",
  team: "Responsible team",
  settle: "Settlement",
};

export const levels = ["low", "normal", "high", "urgent"] as const;

export type Value = { value: string | null; by: "manual" | "ai" | "rule" };
export type Metadata = Partial<
  Record<Field, Partial<Value> & { suggestion?: Value }>
>;

export type Catalog = {
  tags: Pick<Policy["tags"][number], "id" | "name" | "color" | "archived">[];
  teams: { id: string; name: string }[];
  mine: string;
  records: Record<string, { version: string; data: Metadata }>;
};

export function display(catalog: Catalog, field: Field, id?: string | null) {
  if (field === "settle") return "Settle now";
  if (field === "priority") {
    return id ? id[0].toUpperCase() + id.slice(1) : "Normal (default)";
  }
  if (!id) return field === "team" ? "Unassigned" : "Unclassified";

  const options = field === "topic" ? catalog.tags : catalog.teams;
  return options.find((item) => item.id === id)?.name ?? "Unavailable";
}

export function matchesFilter(
  catalog: Catalog,
  thread: string,
  filter: string,
) {
  const data = catalog.records[thread]?.data;
  if (!filter) return true;
  if (filter === "mine") return data?.team?.value === catalog.mine;

  const [field, value] = filter.split(":");
  if (field === "priority")
    return (data?.priority?.value ?? "normal") === value;
  if (field === "topic" || field === "team") {
    return (data?.[field]?.value ?? "") === value;
  }
  return false;
}
