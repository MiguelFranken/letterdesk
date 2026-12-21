import { and, eq } from "drizzle-orm";
import {
  agentServers as servers,
  integrationAudit,
  membership,
  type ToolPolicy,
} from "@/db/schema";
import { scoped, type Transaction } from "../db";
import { seal, unseal } from "../connectors/vault";
import {
  credentials,
  destination,
  environment,
  type Server,
} from "./credentials";
import { readServer, type Credentials, type Call } from "./client";
import { checkDestination } from "./network";
import { z } from "zod";

export type Actor = { tenant: string; userId: string };
const kind = (row: Server) => "integration:" + row.environment + ":" + row.id;
const encrypt = (row: Server, data: Credentials) =>
  seal(row.tenantId, kind(row), data);
const decrypt = (row: Server) =>
  unseal(row.tenantId, kind(row), row.config) as Credentials;
const matches = (who: Actor, id: string) =>
  and(
    eq(servers.tenantId, who.tenant),
    eq(servers.id, id),
    eq(servers.environment, environment()),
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
  if (!m || (admin && !m.owner)) throw Error("Forbidden");
  return m;
}
async function audit(
  tx: Transaction,
  who: Actor,
  server: string,
  event: string,
) {
  await tx
    .insert(integrationAudit)
    .values({ tenantId: who.tenant, actor: who.userId, server, event });
}
async function locked(tx: Transaction, who: Actor, id: string, admin = true) {
  await member(tx, who, admin);
  const [row] = await tx
    .select()
    .from(servers)
    .where(matches(who, id))
    .for("update");
  if (!row) throw Error("Unknown integration");
  return row;
}
async function save(
  tx: Transaction,
  who: Actor,
  row: Server,
  patch: Partial<Server>,
  event: string,
) {
  await tx
    .update(servers)
    .set({ ...patch, updated: new Date(), version: crypto.randomUUID() })
    .where(matches(who, row.id));
  await audit(tx, who, row.id, event);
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
        provider: servers.provider,
        tools: servers.tools,
        scopes: servers.scopes,
      })
      .from(servers)
      .where(
        and(
          eq(servers.environment, environment()),
          admin ? undefined : eq(servers.status, "connected"),
        ),
      )
      .orderBy(servers.name);
  });
}
type NewServer = {
  name: string;
  url: string;
  clientId: string;
  direct: boolean;
  scopes?: string[];
};
export async function begin(who: Actor, input: NewServer | string) {
  const id = typeof input === "string" ? input : crypto.randomUUID();
  return scoped(who.tenant, async (tx) => {
    await member(tx, who, true);
    if (typeof input !== "string") {
      const url = await destination(input.url);
      const direct = input.direct || !!input.clientId;
      await tx.insert(servers).values({
        id,
        tenantId: who.tenant,
        name: input.name,
        url: url.href,
        author: who.userId,
        environment: environment(),
        scopes: direct ? [] : input.scopes,
        provider: direct ? "direct" : "connect",
        connector: direct ? null : "oauth/ld-" + id.replaceAll("-", ""),
        config: "",
      });
    }
    const row = await locked(tx, who, id);
    const old = row.config ? decrypt(row) : {};
    const state = id + "." + crypto.randomUUID();
    const data: Credentials = {
      pending: { state, user: who.userId, expires: Date.now() + 600000 },
      client:
        typeof input === "string"
          ? old.client
          : input.clientId
            ? { client_id: input.clientId }
            : undefined,
    };
    try {
      const callback = new URL(
        "/api/mcp/callback",
        process.env.BETTER_AUTH_URL,
      );
      callback.searchParams.set("state", state);
      const url = await credentials(row, data, who.userId).start(callback.href);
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
        { status: "failed", config: encrypt(row, old) },
        "authorization.failed",
      );
      return null;
    }
  });
}
async function discover(
  row: Server,
  data: Credentials,
  who: Actor,
  call?: Call,
) {
  const bearer = await credentials(row, data, who.userId).access();
  return readServer(row.url, data, bearer, call);
}
function policies(
  tools: Awaited<ReturnType<typeof readServer>>["tools"],
  previous: ToolPolicy[],
) {
  return tools.map((t) => {
    const readOnly = !!t.annotations?.readOnlyHint;
    const old = previous.find((p) => p.name === t.name);
    const mode =
      old?.mode === "allow" && !readOnly
        ? "ask"
        : (old?.mode ?? (previous.length ? "off" : "ask"));
    return { name: t.name, readOnly, mode } satisfies ToolPolicy;
  });
}
export async function finish(
  who: Actor,
  state: string,
  code: string,
  issuer: string | null,
  denied = false,
) {
  const id = z.uuid().parse(state.split(".")[0]);
  return scoped(who.tenant, async (tx) => {
    const row = await locked(tx, who, id);
    const data = decrypt(row);
    if (
      row.status !== "pending" ||
      !data.pending ||
      data.pending.user !== who.userId ||
      data.pending.state !== state
    )
      throw Error("Invalid state");
    try {
      if (
        denied ||
        data.pending.expires < Date.now() ||
        (row.provider === "direct" &&
          issuer &&
          issuer !== data.discovery?.authorizationServerUrl)
      )
        throw Error("Invalid authorization");
      await credentials(row, data, who.userId).complete(code);
      delete data.pending;
      const { tools } = await discover(row, data, who);
      await save(
        tx,
        who,
        row,
        {
          status: "connected",
          config: encrypt(row, data),
          tools: policies(
            tools,
            row.tools.map((t) => ({
              ...t,
              mode: t.mode === "off" ? "off" : "ask",
            })),
          ),
          scopes:
            data.tokens?.scope?.split(/\s+/) ??
            (row.provider === "connect" ? row.scopes : []),
        },
        "authorization.completed",
      );
      return true;
    } catch {
      delete data.pending;
      await save(
        tx,
        who,
        row,
        { status: "failed", config: encrypt(row, data) },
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
        z.object({ name: z.string(), mode: z.enum(["off", "ask", "allow"]) }),
      )
      .max(500),
  }),
]);
export async function manage(who: Actor, input: z.infer<typeof changeSchema>) {
  return scoped(who.tenant, async (tx) => {
    const row = await locked(tx, who, input.id);
    if (input.kind === "configure") {
      if (row.version !== input.version) throw Error("Stale settings");
      const tools = row.tools.map((t) => {
        const mode = input.modes.find((x) => x.name === t.name)?.mode ?? "off";
        if (mode === "allow" && !t.readOnly) throw Error("Approval required");
        return { ...t, mode };
      });
      await save(tx, who, row, { name: input.name, tools }, "configured");
      return "Permissions saved.";
    }
    if (input.kind === "disable") {
      if (row.status !== "connected") throw Error("Not connected");
      await save(tx, who, row, { status: "disabled" }, "disabled");
      return "Integration disabled.";
    }
    const data = decrypt(row);
    if (input.kind === "remove") {
      let revoked = false;
      try {
        revoked = await credentials(row, data, who.userId).revoke();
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
        ? "Integration removed."
        : "Removed locally. Revoke remaining access at the provider.";
    }
    if (
      !["disabled", "connected", "reauthorization-required"].includes(
        row.status,
      )
    )
      throw Error("Authorize first");
    try {
      const { tools } = await discover(row, data, who);
      await save(
        tx,
        who,
        row,
        {
          status: "connected",
          config: encrypt(row, data),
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
) {
  return scoped(who.tenant, async (tx) => {
    const row = await locked(tx, who, id, false);
    if (row.status !== "connected" || version !== row.version)
      throw Error("Integration unavailable");
    const enabled = row.tools.filter((t) => t.mode !== "off");
    if (
      call &&
      !enabled.some(
        (t) =>
          t.name === call.name &&
          (call.approved || (t.mode === "allow" && t.readOnly)),
      )
    )
      throw Error("Approval required");
    const data = decrypt(row);
    const before = JSON.stringify(data);
    try {
      const result = await discover(row, data, who, call);
      if (before !== JSON.stringify(data))
        await tx
          .update(servers)
          .set({ config: encrypt(row, data) })
          .where(matches(who, id));
      await audit(
        tx,
        who,
        id,
        call ? (call.approved ? "tool.approved" : "tool.read") : "discovery",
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
      )
        await save(
          tx,
          who,
          row,
          { status: "reauthorization-required" },
          "access.failed",
        );
      else await audit(tx, who, id, "tool.failed");
      return null;
    }
  });
}
