import { runErasure } from "./worker";

export async function eraseWorkspace(tenant: string, id: string) {
  "use workflow";

  await cleanup(tenant, id);
}

async function cleanup(tenant: string, id: string) {
  "use step";

  await runErasure(tenant, id);
}
