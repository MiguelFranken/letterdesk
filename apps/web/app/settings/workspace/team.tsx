"use client";

import { Users, UserPlus } from "lucide-react";
import { useState, useTransition } from "react";

import { textField } from "@/lib/form";
import type { Roster, Command } from "@/lib/workspace/teams";
import { Button } from "@letterdesk/ui/components/button";
import { Input } from "@letterdesk/ui/components/input";

import { changeTeam } from "../../actions/team-actions";

export function TeamSettings({ groups, members, invites, owner }: Roster) {
  const [pending, start] = useTransition();
  const [invite, setInvite] = useState("");
  const [status, setStatus] = useState("");

  function run(action: Command) {
    setStatus("");

    start(async () => {
      try {
        const result = await changeTeam(action);
        setInvite("");
        setStatus(
          result
            ? "Invitation sent. It expires in 24 hours."
            : "Changes saved.",
        );
      } catch {
        setStatus(
          action.kind === "invite"
            ? "Couldn’t send the invitation. Check the address and pending invitations."
            : "Couldn’t update the team. Check the name and try again.",
        );
      }
    });
  }

  return (
    <section className="mt-8">
      <h2 className="flex items-center gap-2 font-heading">
        <Users size={16} />
        Members
      </h2>
      <p className="mt-1 mb-3 text-ui text-muted-foreground">
        All teams in this workspace share the same inbox and private notes.
      </p>
      <fieldset disabled={pending} className="grid min-w-0 gap-3">
        {groups.map((group) => (
          <div key={group.id} className="rounded-xl border bg-panel px-4">
            <div className="flex flex-wrap items-center justify-between gap-2 py-3">
              <h3 className="font-medium wrap-anywhere">{group.name}</h3>
              {owner && (
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    onClick={() => {
                      const name = prompt("Team name", group.name)?.trim();
                      if (name) {
                        run({ kind: "rename", team: group.id, name });
                      }
                    }}
                  >
                    Rename
                  </Button>
                  <Button
                    variant="outline"
                    onClick={() =>
                      setInvite(invite === group.id ? "" : group.id)
                    }
                  >
                    <UserPlus />
                    Invite
                  </Button>
                </div>
              )}
            </div>
            {invite === group.id && (
              <form
                className="flex gap-2 pb-3"
                onSubmit={(e) => {
                  e.preventDefault();
                  run({
                    kind: "invite",
                    team: group.id,
                    email: textField(
                      new FormData(e.currentTarget),
                      "email",
                    ).trim(),
                  });
                }}
              >
                <Input
                  type="email"
                  name="email"
                  required
                  aria-label="Invite by email"
                  placeholder="colleague@company.com"
                />
                <Button type="submit">Send invite</Button>
              </form>
            )}
            {members
              .filter((m) => m.team === group.id)
              .map((m) => (
                <div
                  key={m.id}
                  className="flex flex-wrap items-center gap-2 border-t py-3 text-ui"
                >
                  <div className="min-w-0 flex-1 basis-40 wrap-anywhere">
                    {m.name}
                    <div className="text-xs text-muted-foreground">
                      {m.email}
                    </div>
                  </div>
                  {m.owner ? (
                    <span className="text-xs text-identity">Owner</span>
                  ) : owner ? (
                    <>
                      <select
                        aria-label={"Move " + m.name}
                        className="max-w-40 rounded-md border bg-elevated p-2"
                        value=""
                        onChange={(e) => {
                          const team = e.target.value;
                          const last =
                            members.filter((person) => person.team === group.id)
                              .length === 1;

                          if (
                            last &&
                            !confirm(
                              "Moving the last member deletes the empty team and its invites. Continue?",
                            )
                          ) {
                            return;
                          }

                          if (team === "new") {
                            const name = prompt("New team name")?.trim();
                            if (name) {
                              run({ kind: "create", name, member: m.id });
                            }
                          } else if (team) {
                            run({ kind: "move", member: m.id, team });
                          }
                        }}
                      >
                        <option disabled value="">
                          Move to…
                        </option>
                        {groups
                          .filter((g) => g.id !== group.id)
                          .map((g) => (
                            <option key={g.id} value={g.id}>
                              {g.name}
                            </option>
                          ))}
                        <option value="new">New team…</option>
                      </select>
                      <Button
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => {
                          if (
                            confirm(
                              "Remove " +
                                m.email +
                                " from this workspace? Empty teams and their invitations will be deleted.",
                            )
                          ) {
                            run({ kind: "remove", member: m.id });
                          }
                        }}
                      >
                        Remove
                      </Button>
                    </>
                  ) : (
                    <span>Member</span>
                  )}
                </div>
              ))}
            {invites
              .filter((i) => i.team === group.id)
              .map((i) => (
                <div
                  key={i.id}
                  className="flex items-center justify-between border-t py-2 text-xs text-muted-foreground"
                >
                  <span className="min-w-0 wrap-anywhere">
                    {i.email} · Expires{" "}
                    {i.expires.toISOString().slice(0, 16).replace("T", " ")} UTC
                  </span>
                  <Button
                    variant="ghost"
                    onClick={() => run({ kind: "revoke", id: i.id })}
                  >
                    Revoke
                  </Button>
                </div>
              ))}
          </div>
        ))}
      </fieldset>
      <p className="mt-2 text-ui text-body" role="status">
        {status}
      </p>
    </section>
  );
}
