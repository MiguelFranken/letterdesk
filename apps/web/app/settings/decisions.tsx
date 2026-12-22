"use client";

import { useState, useTransition } from "react";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";
import { configureDecisions } from "../decision-actions";
import type { Policy } from "@/lib/decisions/policy";
import { fields, labels } from "@/lib/decisions/types";

const descriptions = {
  topic: "Choose one tag for the main customer request.",
  priority: "Assess urgency from deadlines and consequences.",
  team: "Use tag mappings first, then ask Jev about unclear cases.",
  settle: "Check follow-ups only. Automatic settlement waits 60 seconds.",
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
  const [savedTags, setSavedTags] = useState(config.tags);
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
    return savedTags.find((saved) => saved.id === tag.id);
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
      team: null,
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
    const tags = policy.tags.map((tag) =>
      tag.team === id ? { ...tag, team: null } : tag,
    );
    update({ routes, tags });
  }

  function save() {
    start(async () => {
      try {
        const result = await configureDecisions(policy, revision);
        if (result.version) {
          setSavedTags(policy.tags);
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

  const eligible = groups.filter((group) =>
    policy.routes.some((route) => route.id === group.id),
  );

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
                <span className="block font-medium">{labels[field]}</span>
                <span className="text-muted-foreground">
                  {descriptions[field]}
                </span>
              </span>
              <select
                className={control}
                value={policy[field]}
                onChange={(event) => update({ [field]: event.target.value })}
              >
                <option value="off">Off</option>
                <option value="suggest">Suggest</option>
                <option value="automatic">Automatic</option>
              </select>
            </label>
          ))}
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
        </div>

        <section className="space-y-3">
          <h2 className="font-heading text-lg">Routing teams</h2>
          <p className="text-muted-foreground">
            Select eligible teams and describe their work. Assignment keeps
            inbox access unchanged.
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

        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="font-heading text-lg">Topic tags</h2>
            <Button type="button" variant="outline" onClick={addTag}>
              Add tag
            </Button>
          </div>
          <p className="text-muted-foreground">
            Include examples and exclusions so Jev can distinguish similar
            topics.
          </p>
          {policy.tags.map((tag) => (
            <div
              key={tag.id}
              className="space-y-3 rounded-xl border bg-panel p-4"
            >
              <div className="flex items-center gap-3">
                <input
                  aria-label="Tag color"
                  type="color"
                  className="size-8 shrink-0"
                  value={tag.color}
                  onChange={(event) =>
                    editTag(tag.id, { color: event.target.value })
                  }
                />
                <Input
                  required
                  maxLength={64}
                  aria-label="Tag name"
                  placeholder="Vouchers"
                  value={tag.name}
                  onChange={(event) =>
                    editTag(tag.id, { name: event.target.value })
                  }
                />
                <Button
                  variant="ghost"
                  type="button"
                  onClick={() => archiveOrRemove(tag)}
                >
                  {tag.archived && "Restore"}
                  {!tag.archived && (savedTag(tag) ? "Archive" : "Remove")}
                </Button>
              </div>
              {!tag.archived && (
                <>
                  <textarea
                    className={control + " w-full"}
                    required
                    maxLength={400}
                    aria-label="Classification criteria"
                    placeholder="Gift card purchases and redemption. Exclude booking changes."
                    value={tag.criteria}
                    onChange={(event) =>
                      editTag(tag.id, { criteria: event.target.value })
                    }
                  />
                  <label className="flex flex-wrap items-center gap-3">
                    Route to
                    <select
                      className={control}
                      value={tag.team ?? ""}
                      onChange={(event) =>
                        editTag(tag.id, { team: event.target.value || null })
                      }
                    >
                      <option value="">Let Jev choose</option>
                      {eligible.map((team) => (
                        <option key={team.id} value={team.id}>
                          {team.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </>
              )}
            </div>
          ))}
        </section>
      </fieldset>
      <p className="text-muted-foreground">
        Enabled decisions share conversation text with Jev via AI Gateway.
        Saving clears outstanding suggestions and countdowns. Manual selections
        stay in place.
      </p>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={busy}>
          {busy ? "Saving…" : "Save changes"}
        </Button>
        <span role="status">{notice}</span>
      </div>
    </form>
  );
}
