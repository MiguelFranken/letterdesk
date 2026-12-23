import { once } from "node:events";

import { Client, Pool } from "pg";
import type { PoolClient } from "pg";
import { expect, test, vi } from "vitest";

import { db } from "@/lib/db";

test("the runtime pool survives a terminated idle PostgreSQL connection", async () => {
  const pool = db().$client;
  const log = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  const admin = new Client({ connectionString: process.env.DATABASE_URL });
  await admin.connect();

  try {
    const first = await pool.query<{ pid: number }>(
      "select pg_backend_pid() as pid",
    );

    const pid = first.rows[0].pid;
    expect(pool.idleCount).toBe(1);
    expect(pool.listenerCount("error")).toBeGreaterThan(0);

    const dropped = once(pool, "error");
    await admin.query("select pg_terminate_backend($1)", [pid]);
    await dropped;
    expect(log).toHaveBeenCalledWith("Idle PostgreSQL connection dropped", {
      code: "57P01",
    });

    const next = await pool.query<{ pid: number }>(
      "select pg_backend_pid() as pid",
    );

    expect(next.rows[0].pid).not.toBe(pid);
    await expect(pool.query("select 1/0")).rejects.toMatchObject({
      code: "22012",
    });
  } finally {
    await admin.end();
  }
});

test("only retries connection establishment timeouts, once", async () => {
  const pool = db().$client;
  const base: { connect(): Promise<PoolClient> } = Pool.prototype;
  const connect = vi.spyOn(base, "connect");
  const timeout = Error("Connection terminated due to connection timeout");
  const fail = () => Promise.reject(timeout);

  try {
    connect.mockImplementationOnce(fail);
    await expect(pool.query("select 1")).resolves.toBeDefined();
    expect(connect).toHaveBeenCalledTimes(2);

    connect
      .mockClear()
      .mockImplementationOnce(fail)
      .mockImplementationOnce(fail);

    await expect(pool.connect()).rejects.toBe(timeout);
    expect(connect).toHaveBeenCalledTimes(2);

    const denied = Error("authentication failed");
    connect.mockClear().mockImplementationOnce(() => Promise.reject(denied));
    await expect(pool.query("select 1")).rejects.toBe(denied);
    expect(connect).toHaveBeenCalledTimes(1);
  } finally {
    connect.mockRestore();
  }
});
