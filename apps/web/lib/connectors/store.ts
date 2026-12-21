import { and, eq } from "drizzle-orm";
import type { z } from "zod";
import { connectors } from "@/db/schema";
import { scoped, type Transaction } from "../db";
import { unseal, seal } from "./vault";
import type { catalog } from "./catalog";

type Adapter<C, S> = {
  kind: (typeof catalog)[number]["id"];
  validate: z.ZodType<C>;
  fields: (input: FormData, saved?: C) => unknown;
  summary: (config: C, enabled: boolean, version: string) => S;
};

// Only the server chooses an adapter. No browser-supplied tenant or provider IDs.
export function connectorStore<C, S>(adapter: Adapter<C, S>) {
  const match = (tenant: string) =>
    and(eq(connectors.tenantId, tenant), eq(connectors.kind, adapter.kind));
  async function readConnector(tenant: string, transaction?: Transaction) {
    const read = (tx: Transaction) =>
      tx.select().from(connectors).where(match(tenant));
    const [row] = await (transaction
      ? read(transaction)
      : scoped(tenant, read));
    if (!row) return null;
    const config = adapter.validate.parse(unseal(tenant, row.kind, row.config));
    return {
      config,
      version: row.version,
      enabled: row.enabled,
      summary: adapter.summary(config, row.enabled, row.version),
    };
  }
  async function active(tenant: string, version?: string) {
    const row = await readConnector(tenant);
    if (!row?.enabled || (version && row.version !== version))
      throw Error("Connector unavailable");
    return row;
  }
  async function saveConnector(tenant: string, input: FormData) {
    const current = await readConnector(tenant);
    if ((input.get("version") || "") !== (current?.version ?? "")) return false;
    const data = adapter.validate.safeParse(
      adapter.fields(input, current?.config),
    );
    if (!data.success) return false;
    const values = {
      config: seal(tenant, adapter.kind, data.data),
      version: crypto.randomUUID(),
      enabled: input.get("enabled") === "on",
    };
    return scoped(tenant, async (tx) => {
      const result = current
        ? await tx
            .update(connectors)
            .set(values)
            .where(and(match(tenant), eq(connectors.version, current.version)))
            .returning({ version: connectors.version })
        : await tx
            .insert(connectors)
            .values({ ...values, tenantId: tenant, kind: adapter.kind })
            .onConflictDoNothing()
            .returning({ version: connectors.version });
      return result.length === 1;
    });
  }

  return { readConnector, active, saveConnector };
}
