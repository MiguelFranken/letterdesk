import { cache } from "react";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { headers } from "next/headers";
import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import * as schema from "@/db/auth";
import { membership, tenants } from "@/db/schema";
import { db } from "./db";
function createAuth() {
  const baseURL = z.url().parse(process.env.BETTER_AUTH_URL);
  return betterAuth({
    baseURL,
    secret: z.string().min(32).parse(process.env.BETTER_AUTH_SECRET),
    database: drizzleAdapter(db(), { provider: "pg", schema }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    session: { expiresIn: 43200, updateAge: 3600 },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: { "/sign-in/email": { window: 60, max: 6 } },
    },
    advanced: {
      cookiePrefix: "letterdesk",
      ipAddress: { ipAddressHeaders: ["x-vercel-forwarded-for", "x-real-ip"] },
    },
  });
}
let instance: ReturnType<typeof createAuth> | undefined;
export function auth() {
  return (instance ??= createAuth());
}
export const identity = cache(async function identity() {
  const session = await auth().api.getSession({ headers: await headers() });
  if (!session) return null;
  const [row] = await db().transaction(async (tx) => {
    await tx.execute(
      sql`select set_config('app.user_id',${session.user.id},true)`,
    );
    return tx
      .select({
        tenant: membership.tenantId,
        owner: membership.owner,
        workspace: tenants.name,
      })
      .from(membership)
      .innerJoin(tenants, eq(tenants.id, membership.tenantId))
      .where(eq(membership.userId, session.user.id));
  });
  return row
    ? { ...row, name: session.user.name, email: session.user.email }
    : null;
});
export async function requireIdentity() {
  const who = await identity();
  if (!who) throw Error("Sign in required");
  return who;
}
