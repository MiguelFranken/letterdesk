import { afterAll, inject } from "vitest";
import { db } from "@/lib/db";

Object.assign(process.env, inject("postgres"));
afterAll(async () => {
  await db().$client.end();
});
