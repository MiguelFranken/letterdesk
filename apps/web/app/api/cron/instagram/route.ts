import { timingSafeEqual } from "node:crypto";

import { recoverInstagram } from "@/lib/channels/instagram-recovery";
import { db } from "@/lib/db";
import { tenants } from "@letterdesk/database/schema";

function authorized(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 32) {
    return false;
  }

  const expected = Buffer.from("Bearer " + secret);
  const provided = Buffer.from(request.headers.get("authorization") ?? "");

  return (
    provided.length === expected.length && timingSafeEqual(provided, expected)
  );
}

const successful = new Set(["idle", "quiet", "received", "noText"]);

export async function GET(request: Request) {
  const headers = { "Cache-Control": "private, no-store" };
  if (!authorized(request)) {
    return new Response(null, { status: 401, headers });
  }

  // Only workspace IDs are global. Each claim re-enters tenant scope and
  // checks the owner's recovery preference before making any Graph requests.
  const workspaces = await db().select({ id: tenants.id }).from(tenants);
  let failed = 0;
  let checked = 0;
  for (let i = 0; i < workspaces.length; i += 3) {
    const batch = workspaces.slice(i, i + 3);
    const results = await Promise.allSettled(
      batch.map(({ id }) => recoverInstagram(id)),
    );

    for (const result of results) {
      if (result.status === "rejected" || !successful.has(result.value)) {
        failed++;
      } else if (result.value !== "idle") {
        checked++;
      }
    }
  }

  console.info("Instagram recovery completed", { checked, failed });

  return new Response(null, { status: failed ? 503 : 204, headers });
}
