import { start } from "workflow/api";

import { db } from "../database";
import { advance } from "./worker";
import { eraseWorkspace } from "./workflow";

export class ErasureDenied extends Error {
  override name = "ErasureDenied";
}

type Owner = { tenant: string; user: string; session: string };

export async function requestWorkspaceErasure({
  tenant,
  user,
  session,
}: Owner) {
  // Avoid Drizzle's parameter-bearing exceptions on this authentication path.
  const result = await db()
    .$client.query<{ id: string }>(
      "select public.request_workspace_erasure($1, $2, $3) as id",
      [tenant, user, session],
    )
    .catch((error: unknown) => {
      if (
        error instanceof Error &&
        error.message === "Fresh owner session required"
      ) {
        throw new ErasureDenied("Fresh owner session required");
      }

      throw Error("Could not register workspace erasure");
    });

  const { id } = result.rows[0];
  try {
    await start(eraseWorkspace, [tenant, id]);

    return { id, queued: true };
  } catch {
    // The durable fence already committed. Operators can resume with these IDs.
    await advance(tenant, id, "queue_failed");

    return { id, queued: false };
  }
}
