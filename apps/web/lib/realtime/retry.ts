import { publishPending } from "./outbox";

export async function retryNotifications(tenant: string) {
  "use workflow";

  await retryDelivery(tenant);
}

async function retryDelivery(tenant: string) {
  "use step";

  await publishPending(tenant);
}
