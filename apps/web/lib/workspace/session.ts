import { createHash } from "node:crypto";

import { oauthProvider } from "@better-auth/oauth-provider";

import { unconfiguredPreview } from "@/lib/api/origin";
import { agentScopes } from "@letterdesk/api-contract";

export function tokenHash(value: string) {
  return createHash("sha256").update(value).digest("base64url");
}

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { eq, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { z } from "zod";

import * as schema from "@letterdesk/database/auth";
import { membership, tenants } from "@letterdesk/database/schema";

import { db } from "../db";
import { bindSession } from "./audit";
import { sendMail } from "./system-mail";

function createAuth() {
  const baseURL = z.url().parse(process.env.BETTER_AUTH_URL);

  return betterAuth({
    baseURL,
    logger: {
      level: "warn",
      log(level) {
        console.warn("Authentication service diagnostic", { level });
      },
    },
    plugins: [
      oauthProvider({
        disableJwtPlugin: true,
        loginPage: "/oauth/login",
        consentPage: "/oauth/consent",
        resources: [new URL("/api/mcp", baseURL).href],
        clientRegistrationDefaultResources: [new URL("/api/mcp", baseURL).href],
        scopes: [...agentScopes, "offline_access"],
        grantTypes: ["authorization_code", "refresh_token"],
        allowDynamicClientRegistration: true,
        allowUnauthenticatedClientRegistration: true,
        storeTokens: { hash: tokenHash },
        postLogin: {
          page: "/inbox",
          shouldRedirect: () => false,
          consentReferenceId: async ({ user }) => {
            const member = await membershipFor(user.id);
            if (!member) {
              throw Error("Workspace required");
            }

            return member.tenant + ":" + member.team;
          },
        },
      }),
    ],
    secret: z.string().min(32).parse(process.env.BETTER_AUTH_SECRET),
    database: drizzleAdapter(db(), { provider: "pg", schema }),
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      expiresIn: 3600,
      async sendVerificationEmail({ user, token }) {
        await sendMail(user.email, { kind: "verify", token });
      },
    },
    emailAndPassword: {
      requireEmailVerification: true,
      enabled: true,

      minPasswordLength: 12,
      maxPasswordLength: 128,
    },
    session: { expiresIn: 43_200, updateAge: 3600 },
    rateLimit: {
      enabled: true,
      storage: "database",
      customRules: {
        "/sign-up/email": { window: 60, max: 5 },
        "/sign-in/email": { window: 60, max: 6 },
      },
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

export const currentSession = cache(async () => {
  const requestHeaders = await headers();

  return unconfiguredPreview()
    ? null
    : auth().api.getSession({ headers: requestHeaders });
});

export const identity = cache(async function identity() {
  const session = await currentSession();
  if (!session) {
    return null;
  }

  const row = await membershipFor(session.user.id);

  return row
    ? bindSession(
        {
          ...row,
          userId: session.user.id,
          name: session.user.name,
          email: session.user.email,
        },
        session.session.token,
      )
    : null;
});

export async function requireIdentity() {
  const who = await identity();
  if (!who) {
    // Redirecting to the already mounted inbox can leave its cached UI visible.
    redirect("/login");
  }

  return who;
}

export async function membershipFor(userId: string) {
  const [row] = await db().transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id',${userId},true)`);

    return tx
      .select({
        tenant: membership.tenantId,
        team: membership.teamId,
        owner: membership.owner,
        workspace: tenants.name,
      })
      .from(membership)
      .innerJoin(tenants, eq(tenants.id, membership.tenantId))
      .where(
        sql`${membership.userId} = ${userId} and not public.erasure_fenced(${membership.tenantId})`,
      );
  });

  return row;
}
