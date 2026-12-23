import { and, eq } from "drizzle-orm";
import { z } from "zod";

import {
  mcpConnectors as servers,
  connectorAudit,
  membership,
} from "@letterdesk/database/schema";
import type { ToolPolicy } from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { checkDraftAccess } from "../drafts/scope";
import { seal, unseal } from "../workspace/vault";
import { readServer } from "./client";
import type { Call } from "./client";
import { credentials, destination, environment } from "./credentials";
import type { Server } from "./credentials";
import { checkDestination } from "./network";

const attempt = z.object({
  pending: z
    .object({
      state: z.string(),
      user: z.string(),
      expires: z.number(),
      initial: z.boolean().optional(),
    })
    .optional(),
});

type Attempt = z.infer<typeof attempt>;

export type Actor = { tenant: string; userId: string };
const kind = (row: Server) => "connector:" + row.environment + ":" + row.id;
const encrypt = (row: Server, data: Attempt) =>
  seal(row.tenantId, kind(row), data);

const decrypt = (row: Server) =>
  attempt.parse(unseal(row.tenantId, kind(row), row.config));

const matches = (who: Actor, id: string) =>
  and(
    eq(servers.tenantId, who.tenant),
    eq(servers.id, id),
    eq(servers.environment, environment()),
    eq(servers.provider, "connect"),
  );

export async function member(tx: Transaction, who: Actor, admin = false) {
  const [m] = await tx
    .select()
    .from(membership)
    .where(
      and(
        eq(membership.tenantId, who.tenant),
        eq(membership.userId, who.userId),
      ),
    );

  if (!m || (admin && !m.owner)) {
    throw Error("Forbidden");
  }

  return m;
}

async function audit(
  tx: Transaction,
  who: Actor,
  server: string,
  event: string,
) {
  await tx.insert(connectorAudit).values({
    tenantId: who.tenant,
    actor: who.userId,
    connectorId: server,
    event,
  });
}

async function locked(tx: Transaction, who: Actor, id: string, admin = true) {
  await member(tx, who, admin);
  const [row] = await tx
    .select()
    .from(servers)
    .where(matches(who, id))
    .for("update");

  if (!row) {
    throw Error("Unknown connector");
  }

  return row;
}

async function save(
  tx: Transaction,
  who: Actor,
  row: Server,
  patch: Partial<Server>,
  event: string,
) {
  const version = crypto.randomUUID();
  await tx
    .update(servers)
    .set({ ...patch, updated: new Date(), version })
    .where(matches(who, row.id));

  await audit(tx, who, row.id, event);

  return version;
}

export async function list(who: Actor, admin = false) {
  return scoped(who.tenant, async (tx) => {
    await member(tx, who, admin);

    return tx
      .select({
        id: servers.id,
        name: servers.name,
        status: servers.status,
        version: servers.version,
        url: servers.url,

        tools: servers.tools,
      })
      .from(servers)
      .where(
        and(
          eq(servers.environment, environment()),
          eq(servers.provider, "connect"),
          admin ? undefined : eq(servers.status, "connected"),
        ),
      )
      .orderBy(servers.name);
  });
}

type NewServer = {
  name: string;
  url: string;
};

export async function begin(who: Actor, input: NewServer | string) {
  const id = typeof input === "string" ? input : crypto.randomUUID();

  return scoped(who.tenant, async (tx) => {
    await member(tx, who, true);
    if (typeof input !== "string") {
      const url = await destination(input.url);
      await tx.insert(servers).values({
        id,
        tenantId: who.tenant,
        name: input.name,
        url: url.href,
        author: who.userId,
        environment: environment(),
        provider: "connect",
        providerUid: "oauth/ld-" + id.replaceAll("-", ""),
        config: "",
      });
    }

    const row = await locked(tx, who, id);
    const state = id + "." + crypto.randomUUID();
    const data: Attempt = {
      pending: {
        initial: typeof input !== "string",
        state,
        user: who.userId,
        expires: Date.now() + 600_000,
      },
    };

    try {
      const callback = new URL(
        "/api/mcp/callback",
        process.env.BETTER_AUTH_URL,
      );

      callback.searchParams.set("state", state);
      const url = await credentials(row, who.userId).start(callback.href);
      await checkDestination(url.url);
      await save(
        tx,
        who,
        row,
        {
          status: "pending",
          author: who.userId,
          config: encrypt(row, data),
        },
        "authorization.started",
      );

      return url;
    } catch {
      await save(
        tx,
        who,
        row,
        { status: "failed", config: "" },
        "authorization.failed",
      );

      return null;
    }
  });
}

async function discover(
  row: Server,
  who: Actor,
  call?: Call,
  chatOnly = false,
) {
  const bearer = await credentials(row, who.userId).access();
  const reviewed =
    call &&
    row.tools.some((t) => t.name === call.name && t.reviewedRead && t.readOnly);

  return readServer(row.url, bearer, call, reviewed, chatOnly);
}

function policies(
  tools: Awaited<ReturnType<typeof readServer>>["tools"],
  previous: Array<ToolPolicy>,
  initial = false,
) {
  return tools.map((t) => {
    const old = previous.find((p) => p.name === t.name);
    const reviewedRead =
      old?.reviewedRead === true && t.annotations?.readOnlyHint === undefined;

    const readOnly = t.annotations?.readOnlyHint ?? reviewedRead;
    // Refreshes must never silently expand an existing allowlist.
    const mode =
      old?.mode === "allow" && !readOnly
        ? "off"
        : (old?.mode ?? (initial ? (readOnly ? "allow" : "chat") : "off"));

    return {
      name: t.name,
      readOnly,
      mode,
      ...(reviewedRead && { reviewedRead: true }),
    } satisfies ToolPolicy;
  });
}

export async function finish(who: Actor, state: string, denied = false) {
  const id = z.uuid().parse(state.split(".")[0]);

  return scoped(who.tenant, async (tx) => {
    const row = await locked(tx, who, id);
    const data = decrypt(row);
    if (
      row.status !== "pending" ||
      !data.pending ||
      data.pending.user !== who.userId ||
      data.pending.state !== state
    ) {
      throw Error("Invalid state");
    }

    try {
      if (denied || data.pending.expires < Date.now()) {
        throw Error("Invalid authorization");
      }

      const { tools } = await discover(row, who);
      await save(
        tx,
        who,
        row,
        {
          status: "connected",
          config: "",
          tools: policies(tools, row.tools, data.pending.initial),
        },
        "authorization.completed",
      );

      return true;
    } catch {
      await save(
        tx,
        who,
        row,
        { status: "failed", config: "" },
        "authorization.failed",
      );

      return false;
    }
  });
}

export const changeSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.enum(["test", "disable", "remove"]), id: z.uuid() }),
  z.object({
    kind: z.literal("configure"),
    id: z.uuid(),
    name: z.string().trim().min(1).max(64),
    version: z.uuid(),
    modes: z
      .array(
        z.object({
          name: z.string(),
          mode: z.enum(["off", "ask", "allow", "chat"]),
        }),
      )
      .max(500),
  }),
]);

export async function manage(who: Actor, input: z.infer<typeof changeSchema>) {
  return scoped(who.tenant, async (tx) => {
    const row = await locked(tx, who, input.id);
    if (input.kind === "configure") {
      if (row.version !== input.version) {
        throw Error("Stale settings");
      }

      const tools = row.tools.map((t) => {
        const mode = input.modes.find((x) => x.name === t.name)?.mode ?? "off";
        if (mode === "allow" && !t.readOnly) {
          throw Error("Approval required");
        }

        return { ...t, mode };
      });

      const version = await save(
        tx,
        who,
        row,
        { name: input.name, tools },
        "configured",
      );

      return { version };
    }

    if (input.kind === "disable") {
      if (row.status !== "connected") {
        throw Error("Not connected");
      }

      await save(tx, who, row, { status: "disabled" }, "disabled");

      return "Connector disabled.";
    }

    if (input.kind === "remove") {
      let revoked = false;
      try {
        revoked = await credentials(row, who.userId).revoke();
      } catch {
        /* remote grant may have expired */
      }

      if (!revoked && row.provider === "connect" && row.status !== "failed") {
        await save(tx, who, row, { status: "disabled" }, "revoke.failed");

        return "Disabled. Revocation failed. Retry removal.";
      }

      await tx.delete(servers).where(matches(who, row.id));
      await audit(tx, who, row.id, revoked ? "revoked" : "removed.locally");

      return revoked
        ? "Connector removed."
        : "Removed locally. Revoke remaining access at the provider.";
    }

    if (
      !["disabled", "connected", "reauthorization-required"].includes(
        row.status,
      )
    ) {
      throw Error("Authorize first");
    }

    try {
      const { tools } = await discover(row, who);
      await save(
        tx,
        who,
        row,
        {
          status: "connected",
          config: "",
          tools: policies(tools, row.tools),
        },
        "tested",
      );

      return "Connected. Tools refreshed.";
    } catch {
      await save(
        tx,
        who,
        row,
        { status: "reauthorization-required" },
        "test.failed",
      );

      return "Connection failed. Reconnect and try again.";
    }
  });
}

export async function invoke(
  who: Actor,
  id: string,
  version: string,
  call?: Call,
  drafting?: { run: string; thread: string; team: string },
) {
  return scoped(who.tenant, async (tx) => {
    if (drafting) {
      const settings = await checkDraftAccess(tx, { ...who, ...drafting });
      if (!settings.connectorIds.includes(id) || call?.approved) {
        throw Error("Forbidden");
      }
    }

    const row = await locked(tx, who, id, false);
    if (row.status !== "connected" || version !== row.version) {
      throw Error("Connector unavailable");
    }

    const enabled = row.tools.filter((t) =>
      drafting ? t.mode === "allow" && t.readOnly : t.mode !== "off",
    );

    const chatOnly =
      !drafting &&
      !!call &&
      enabled.some((t) => t.mode === "chat" && t.name === call.name);

    if (
      call &&
      !chatOnly &&
      !enabled.some(
        (t) =>
          t.name === call.name &&
          (call.approved || (t.mode === "allow" && t.readOnly)),
      )
    ) {
      throw Error("Approval required");
    }

    try {
      const result = await discover(row, who, call, chatOnly);
      await audit(
        tx,
        who,
        id,
        chatOnly
          ? "tool.chat"
          : call
            ? call.approved
              ? "tool.approved"
              : "tool.read"
            : "discovery",
      );

      return {
        ...result,
        tools: result.tools.filter((t) =>
          enabled.some((p) => p.name === t.name),
        ),
      };
    } catch (error) {
      if (
        !call ||
        /unauthorized|401|No grant|Reconnect|authorization_required/i.test(
          String(error),
        )
      ) {
        await save(
          tx,
          who,
          row,
          { status: "reauthorization-required" },
          "access.failed",
        );
      } else {
        await audit(tx, who, id, "tool.failed");
      }

      return null;
    }
  });
}
