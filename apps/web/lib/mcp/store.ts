import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { agentServers as servers, teams } from "@/db/schema";
import { scoped } from "../db";
import { seal, unseal } from "../connectors/vault";
import { authorize, readServer, type Credentials } from "./client";
import { publicUrl } from "./network";

const kind = (team: string, id: string) => "mcp:" + team + ":" + id;
export async function begin(
  tenant: string,
  user: string,
  team: string,
  name: string,
  url: string,
  clientId: string,
) {
  const endpoint = publicUrl(url);
  if (endpoint.search) throw Error("Remove query parameters");
  const [valid] = await scoped(tenant, (tx) =>
    tx.select().from(teams).where(eq(teams.id, team)),
  );
  if (!valid) throw Error("Invalid team");
  const id = crypto.randomUUID();
  const data: Credentials = {
    pending: {
      user,
      expires: Date.now() + 600000,
      state: id + "." + crypto.randomUUID(),
    },
    client: clientId ? { client_id: clientId } : undefined,
  };
  const location = await authorize(endpoint.href, data);
  const config = seal(tenant, kind(team, id), data);
  await scoped(tenant, (tx) =>
    tx.insert(servers).values({
      tenantId: tenant,
      teamId: team,
      id,
      name,
      url: endpoint.href,
      config,
    }),
  );
  return location;
}

export async function finish(
  tenant: string,
  user: string,
  state: string,
  code: string,
  issuer: string | null,
) {
  const id = z.uuid().parse(state.split(".")[0]);
  const [row] = await scoped(tenant, (tx) =>
    tx.select().from(servers).where(eq(servers.id, id)),
  );
  if (!row || row.connected || !code) throw Error("Invalid callback");
  const key = kind(row.teamId, id);
  const data = unseal(tenant, key, row.config) as Credentials;
  if (
    !data.pending ||
    data.pending.user !== user ||
    data.pending.state !== state ||
    data.pending.expires < Date.now() ||
    (issuer && issuer !== data.discovery?.authorizationServerUrl)
  )
    throw Error("Invalid state");
  const lock = crypto.randomUUID();
  const [claimed] = await scoped(tenant, (tx) =>
    tx
      .update(servers)
      .set({ version: lock, config: seal(tenant, key, {}) })
      .where(and(eq(servers.id, id), eq(servers.version, row.version)))
      .returning({ id: servers.id }),
  );
  if (!claimed) throw Error("Expired");
  await authorize(row.url, data, code);
  await readServer(row.url, data);
  await scoped(tenant, (tx) =>
    tx
      .update(servers)
      .set({ connected: true, config: seal(tenant, key, data) })
      .where(and(eq(servers.id, id), eq(servers.version, lock))),
  );
}

export const operation = z.object({
  server: z.uuid(),
  call: z
    .object({
      name: z.string().max(128),
      args: z.record(z.string(), z.unknown()),
    })
    .optional(),
});
export async function lookup(
  tenant: string,
  team: string,
  input: z.infer<typeof operation>,
) {
  const [row] = await scoped(tenant, (tx) =>
    tx
      .select()
      .from(servers)
      .where(
        and(
          eq(servers.id, input.server),
          eq(servers.teamId, team),
          eq(servers.connected, true),
        ),
      ),
  );
  if (!row) throw Error("Not connected");
  const key = kind(team, row.id);
  const data = unseal(tenant, key, row.config) as Credentials;
  const before = JSON.stringify(data);
  const result = await readServer(row.url, data, input.call);
  if (JSON.stringify(data) !== before)
    await scoped(tenant, (tx) =>
      tx
        .update(servers)
        .set({ config: seal(tenant, key, data), version: crypto.randomUUID() })
        .where(and(eq(servers.id, row.id), eq(servers.version, row.version))),
    );
  return result;
}
