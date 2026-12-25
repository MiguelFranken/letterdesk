import { scoped } from "@/lib/db";
import { readVersion } from "@/lib/realtime/version";
import { identity } from "@/lib/workspace/session";

export async function GET() {
  const headers = new Headers({ "Cache-Control": "private, no-store" });
  const revision = process.env.VERCEL_GIT_COMMIT_SHA;
  if (revision) {
    headers.set("X-Letterdesk-Revision", revision);
  }

  const who = await identity();
  if (!who) {
    return new Response(null, { status: 401, headers });
  }

  const version = await scoped(
    who.tenant,
    (tx) => readVersion(tx, who),
    "snapshot",
  );

  return new Response(version, { headers });
}
