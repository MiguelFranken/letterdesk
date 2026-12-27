import { sql } from "drizzle-orm";

import { auditSession } from "../audit-context";
import { scoped } from "../db";

type Member = { tenant: string; owner: boolean };

// Identity objects also reach Client Components. Keep bearer credentials out
// of their enumerable properties and limit propagation to a single operation.
const sessions = new WeakMap<Member, string>();

export function bindSession<T extends Member>(member: T, token: string) {
  sessions.set(member, token);

  return member;
}

export async function asMember<T>(who: Member, operation: () => Promise<T>) {
  const token = sessions.get(who);
  if (!token) {
    throw Error("Session required");
  }

  return auditSession.run(token, operation);
}

export async function asOwner<T>(who: Member, operation: () => Promise<T>) {
  return asMember(who, async () => {
    if (!who.owner) {
      await scoped(who.tenant, (tx) =>
        tx.execute(sql`select public.deny_access(
          current_setting('app.audit_session'), gen_random_uuid()
        )`),
      );

      throw Error("Forbidden");
    }

    return operation();
  });
}
