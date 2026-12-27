import { and, eq } from "drizzle-orm";
import type { z } from "zod";

import { channels } from "@letterdesk/database/schema";

import { scoped } from "../db";
import type { Transaction } from "../db";
import { unseal, seal } from "../workspace/vault";
import type { catalog } from "./catalog";

type Reader<C, S> = {
  kind: (typeof catalog)[number]["id"];
  validate: z.ZodType<C>;
  summary: (config: C, enabled: boolean, version: string) => S;
};

// Only the server chooses an adapter. No browser-supplied tenant or provider IDs.
export function channelReader<C, S>(adapter: Reader<C, S>) {
  const match = (tenant: string) =>
    and(eq(channels.tenantId, tenant), eq(channels.kind, adapter.kind));

  async function readChannel(tenant: string, transaction?: Transaction) {
    const read = (tx: Transaction) =>
      tx.select().from(channels).where(match(tenant));

    const [row] = await (transaction
      ? read(transaction)
      : scoped(tenant, read));

    if (!row) {
      return null;
    }

    const config = adapter.validate.parse(unseal(tenant, row.kind, row.config));

    return {
      config,
      displayName: row.displayName,
      signature: row.signature,
      version: row.version,
      enabled: row.enabled,
      summary: adapter.summary(config, row.enabled, row.version),
    };
  }

  async function active(tenant: string, version?: string) {
    const row = await readChannel(tenant);
    if (!row?.enabled || (version && row.version !== version)) {
      throw Error("Channel unavailable");
    }

    return row;
  }

  return { readChannel, active, match };
}

type Adapter<C, S> = Reader<C, S> & {
  fields: (input: FormData, saved?: C) => unknown;
};

export function channelStore<C, S>(adapter: Adapter<C, S>) {
  const { readChannel, active, match } = channelReader(adapter);

  async function writeChannel(tenant: string, input: FormData) {
    const current = await readChannel(tenant);
    if ((input.get("version") || "") !== (current?.version ?? "")) {
      return false;
    }

    const data = adapter.validate.safeParse(
      adapter.fields(input, current?.config),
    );

    if (!data.success) {
      return false;
    }

    const enabled = input.get("enabled") === "on";

    const values = {
      config: seal(tenant, adapter.kind, data.data),
      version: crypto.randomUUID(),
      enabled,
    };

    return scoped(tenant, async (tx) => {
      const result = current
        ? await tx
            .update(channels)
            .set(values)
            .where(and(match(tenant), eq(channels.version, current.version)))
            .returning({ version: channels.version })
        : await tx
            .insert(channels)
            .values({ ...values, tenantId: tenant, kind: adapter.kind })
            .onConflictDoNothing()
            .returning({ version: channels.version });

      return result[0]?.version ?? false;
    });
  }

  async function saveChannel(tenant: string, input: FormData) {
    return Boolean(await writeChannel(tenant, input));
  }

  return { readChannel, active, saveChannel, writeChannel };
}
