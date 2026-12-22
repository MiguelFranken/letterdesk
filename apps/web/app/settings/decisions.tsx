"use client";

import { useState, useTransition } from "react";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { configureDecisions } from "../decision-actions";
import type { Policy } from "@/lib/decisions/policy";
import { ChevronRight, Plus } from "lucide-react";
import { fields } from "@/lib/decisions/types";

const titles = {
  topic: "Tag conversations",
  priority: "Set priority",
  team: "Assign a team",
  settle: "Settle conversations",
};

type Group = { id: string; name: string };
type Tag = Policy["tags"][number];

const control = "rounded-md border bg-background px-2 py-1.5 text-ui";

export function DecisionSettings({
  config,
  version,
  groups,
}: {
  config: Policy;
  version: string | null;
  groups: Group[];
}) {
  const [policy, setPolicy] = useState(config);
  const [saved, setSaved] = useState(config);
  const [revision, setRevision] = useState(version);
  const [notice, setNotice] = useState("");
  const [busy, start] = useTransition();

  function update(patch: Partial<Policy>) {
    setNotice("");
    setPolicy({ ...policy, ...patch });
  }

  function editTag(id: string, patch: Partial<Tag>) {
    update({
      tags: policy.tags.map((tag) =>
        tag.id === id ? { ...tag, ...patch } : tag,
      ),
    });
  }

  function savedTag(tag: Tag) {
    return saved.tags.find((saved) => saved.id === tag.id);
  }

  function archiveOrRemove(tag: Tag) {
    const saved = savedTag(tag);
    if (!saved) {
      update({ tags: policy.tags.filter((item) => item.id !== tag.id) });
      return;
    }
    editTag(tag.id, {
      name: tag.name.trim() || saved.name,
      criteria: tag.criteria.trim() || saved.criteria,
      archived: !tag.archived,
    });
  }

  function addTag() {
    const tag = {
      id: crypto.randomUUID(),
      name: "",
      criteria: "",
      color: "#6366f1",
      archived: false,
    };
    update({ tags: [...policy.tags, tag] });
  }

  function editRoute(id: string, remit: string | null) {
    const routes = policy.routes.filter((route) => route.id !== id);
    if (remit !== null) {
      update({ routes: [...routes, { id, remit }] });
      return;
    }
    update({ routes });
  }

  function save() {
    start(async () => {
      try {
        const result = await configureDecisions(policy, revision);
        if (result.version) {
          setSaved(policy);
          setRevision(result.version);
          setNotice("Settings saved.");
        } else {
          setNotice(result.error ?? "Could not save settings.");
        }
      } catch {
        setNotice("Could not save settings. Reload and try again.");
      }
    });
  }

  const descriptions = {
    topic: "Pick the tag that best matches the main request.",
    priority: "Flag time-sensitive requests based on deadlines and impact.",
    team:
      groups.length === 1
        ? "Use " + groups[0].name + " for incoming requests."
        : "Match requests to the team that handles them.",
    settle:
      policy.settle === "automatic"
        ? "Settle resolved follow-ups after 60 seconds. You can cancel during the countdown."
        : "Check whether a follow-up still needs a reply.",
  };
  const showTeams = groups.length > 1 && policy.team !== "off";
  const changed = JSON.stringify(policy) !== JSON.stringify(saved);

  return (
    <form action={save} className="space-y-5 text-ui">
      <fieldset disabled={busy} className="space-y-6">
        <div className="divide-y rounded-xl border bg-panel">
          {fields.map((field) => (
            <label
              key={field}
              className="flex items-center justify-between gap-3 p-4"
            >
              <span>
                <span className="block font-medium">{titles[field]}</span>
                <span className="text-muted-foreground">
                  {descriptions[field]}
                </span>
              </span>
              <select
                className={control}
                aria-label={titles[field]}
                value={policy[field]}
                onChange={(event) => update({ [field]: event.target.value })}
              >
                <option value="off">Off</option>
                <option value="suggest">Suggest</option>
                <option value="automatic">Automatic</option>
              </select>
            </label>
          ))}
          {policy.priority !== "off" && (
            <label className="flex flex-wrap items-center justify-between gap-3 p-4">
              Time zone for deadlines
              <Input
                className="max-w-56"
                value={policy.zone}
                placeholder="Europe/Berlin"
                onChange={(event) => update({ zone: event.target.value })}
                required
              />
            </label>
          )}
        </div>

        {showTeams && (
          <section className="space-y-3">
            <h2 className="font-heading text-lg">Teams</h2>
            <p className="text-muted-foreground">
              Choose who handles incoming requests. If you select one team, it
              handles all requests.
            </p>
            {groups.map((group) => {
              const route = policy.routes.find((item) => item.id === group.id);
              return (
                <div key={group.id} className="space-y-2 rounded-lg border p-3">
                  <label className="flex items-center gap-2">
                    <input
                      type="checkbox"
                      checked={!!route}
                      onChange={(event) =>
                        editRoute(group.id, event.target.checked ? "" : null)
                      }
                    />
                    {group.name}
                  </label>
                  {route && (
                    <Input
                      required
                      maxLength={300}
                      aria-label={group.name + " responsibilities"}
                      placeholder="Handles bookings, cancellations and schedule changes"
                      value={route.remit}
                      onChange={(event) =>
                        editRoute(group.id, event.target.value)
                      }
                    />
                  )}
                </div>
              );
            })}
          </section>
        )}

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg">Topic tags</h2>
            <Button type="button" variant="outline" onClick={addTag}>
              <Plus size={15} /> Add tag
            </Button>
          </div>
          {policy.tags.length === 0 ? (
            <p className="text-muted-foreground">
              Add a topic you often hear about, like bookings or gift cards.
            </p>
          ) : (
            <div className="divide-y rounded-xl border bg-panel">
              {policy.tags.map((tag) => (
                <TagEditor
                  key={tag.id}
                  tag={tag}
                  isNew={!savedTag(tag)}
                  edit={(patch) => editTag(tag.id, patch)}
                  archive={() => archiveOrRemove(tag)}
                />
              ))}
            </div>
          )}
        </section>
      </fieldset>
      <details className="text-muted-foreground">
        <summary className="cursor-pointer">How AI uses conversations</summary>
        <p className="mt-2">
          AI reviews the emails in a conversation for the tasks you turn on.
          Private notes and unsent drafts stay out of this review.
        </p>
      </details>
      <div className="sticky bottom-0 space-y-2 border-t bg-background py-3">
        {changed && (
          <p className="text-muted-foreground">
            Saving dismisses pending suggestions and stops active timers.
          </p>
        )}
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy || !changed}>
            {busy ? "Saving…" : "Save changes"}
          </Button>
          <span role="status">{notice}</span>
        </div>
      </div>
    </form>
  );
}

function TagEditor({
  tag,
  isNew,
  edit,
  archive,
}: {
  tag: Tag;
  isNew: boolean;
  edit: (patch: Partial<Tag>) => void;
  archive: () => void;
}) {
  const [open, setOpen] = useState(isNew);
  return (
    <details
      className="group"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary className="flex cursor-pointer list-none items-center gap-3 p-4">
        <span
          className="size-3 shrink-0 rounded-full"
          style={{ backgroundColor: tag.color }}
        />
        <span className="min-w-0 flex-1 truncate font-medium">
          {tag.name || "New tag"}
        </span>
        {tag.archived && (
          <span className="text-muted-foreground">Archived</span>
        )}
        <ChevronRight className="size-4 shrink-0 group-open:rotate-90" />
      </summary>
      <div className="space-y-3 px-4 pb-4">
        {!tag.archived && (
          <>
            <div className="flex items-center gap-3">
              <input
                aria-label="Tag color"
                type="color"
                className="size-8 shrink-0 cursor-pointer"
                value={tag.color}
                onChange={(event) => edit({ color: event.target.value })}
              />
              <Input
                required
                maxLength={64}
                aria-label="Tag name"
                placeholder="Gift cards"
                value={tag.name}
                onChange={(event) => edit({ name: event.target.value })}
              />
            </div>
            <label className="block space-y-1">
              <span>When to use this tag</span>
              <textarea
                className={control + " w-full"}
                rows={3}
                required
                maxLength={400}
                placeholder="Questions about buying, redeeming or extending a gift card."
                value={tag.criteria}
                onChange={(event) => edit({ criteria: event.target.value })}
              />
            </label>
          </>
        )}
        <Button type="button" variant="ghost" onClick={archive}>
          {tag.archived && "Restore tag"}
          {!tag.archived && (isNew ? "Remove tag" : "Archive tag")}
        </Button>
      </div>
    </details>
  );
}
