import type { ReactNode } from "react";

export function SettingsPanel({ children }: { children: ReactNode }) {
  return (
    <div className="divide-y overflow-hidden rounded-xl border bg-panel text-ui">
      {children}
    </div>
  );
}

export function SettingsSection({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading text-lg">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export type TeamOptions = {
  groups: Array<{ id: string; name: string }>;
  initial: string;
};

export function TeamSelect({
  groups,
  team,
  onChange,
}: Pick<TeamOptions, "groups"> & {
  team: string;
  onChange: (team: string) => void;
}) {
  return (
    <select
      aria-label="Team"
      className="max-w-52 truncate rounded-md border bg-panel px-2 py-1 text-ui"
      value={team}
      onChange={(event) => onChange(event.target.value)}
    >
      {groups.map((group) => (
        <option key={group.id} value={group.id}>
          {group.name}
        </option>
      ))}
    </select>
  );
}
