import { ORPCError } from "@orpc/server";
import { sql } from "drizzle-orm";
import { z } from "zod";

import { auditSession } from "@/lib/audit-context";
import { scoped } from "@/lib/db";
import { requestWorkspaceErasure } from "@/lib/erasure/service";
import { asMember } from "@/lib/workspace/audit";
import type { requireIdentity } from "@/lib/workspace/session";
import type { denialReason } from "@letterdesk/database/audit";

type Member = Awaited<ReturnType<typeof requireIdentity>>;

export const eraseInput = z.strictObject({
  scope: z.string().max(256),
  confirmation: z.string().max(128),
});

function enabled() {
  return process.env.LETTERDESK_ERASURE_ENABLED === "true";
}

async function freshSession(who: Member) {
  return scoped(who.tenant, async (tx) => {
    const { rows } = await tx.execute<{ fresh: boolean }>(sql`
      select exists (
        select from public.auth_session
        where token = current_setting('app.audit_session') and user_id = ${who.userId}
          and expires_at > clock_timestamp()
          and created_at between clock_timestamp() - interval '5 minutes' and clock_timestamp()
      ) as fresh
    `);

    return rows[0].fresh;
  });
}

export async function privacySettings(who: Member) {
  // Display hint only. The erasure transaction checks the live membership and
  // sign-in time again after acquiring the exclusive workspace lock.
  const available = enabled();
  const fresh = available && (await freshSession(who));

  return { workspace: who.workspace, available, fresh };
}

async function deny(
  who: Member,
  reason: z.infer<typeof denialReason>,
): Promise<never> {
  await scoped(who.tenant, (tx) =>
    tx.execute(sql`
      select public.deny_erasure(current_setting('app.audit_session'), gen_random_uuid(), ${reason})
    `),
  );

  if (reason === "reauth_required") {
    throw new ORPCError("PRECONDITION_FAILED");
  }

  throw new ORPCError("FORBIDDEN");
}

export function eraseWorkspace(who: Member, input: z.infer<typeof eraseInput>) {
  return asMember(who, async () => {
    if (!who.owner) {
      return deny(who, "not_owner");
    }

    if (!enabled()) {
      throw new ORPCError("NOT_FOUND");
    }

    // The browser may have switched accounts since the panel opened.
    // Never use the expected scope to choose the target.
    if (
      input.scope !== who.tenant + ":" + who.userId ||
      input.confirmation !== "DELETE"
    ) {
      return deny(who, "confirmation_required");
    }

    const session = auditSession.getStore();
    if (!session) {
      throw new ORPCError("UNAUTHORIZED");
    }

    try {
      return await requestWorkspaceErasure({
        tenant: who.tenant,
        user: who.userId,
        session,
      });
    } catch (error) {
      if (error instanceof Error && error.name === "ErasureDenied") {
        // Record the denial only after the erasure transaction rolled back.
        return deny(who, "reauth_required");
      }

      throw new ORPCError("INTERNAL_SERVER_ERROR");
    }
  });
}
