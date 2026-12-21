import { start } from "workflow/api";
import { runAutomation } from "@/lib/process";
import { receiver, verifyBridge } from "@/lib/connectors/ingress";
import { saveIncoming } from "@/lib/inbound";
export async function POST(request: Request) {
  if (!request.headers.has("x-bridge-signature"))
    return new Response(null, { status: 401 });
  const route = await receiver(request, "bridge");
  if (!route) return new Response(null, { status: 404 });
  const result = await verifyBridge(request, route.config);
  if (typeof result === "number") return new Response(null, { status: result });
  const jobs = await saveIncoming(route.tenant, result);
  await Promise.all(
    jobs.map((job) => start(runAutomation, [route.tenant, job.id])),
  );
  return new Response(null, { status: 204 });
}
