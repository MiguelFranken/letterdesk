import { readFile } from "node:fs/promises";

import { Client } from "pg";
import { z } from "zod";

import { inventory } from "../lib/erasure/memory";
import {
  eraseConversation,
  previewConversation,
  reviewConversation,
} from "../lib/erasure/support";
import { runErasure } from "../lib/erasure/worker";

async function main() {
  const [operation, workspace, target, confirmation] = process.argv.slice(2);
  const tenant = z.uuid().parse(workspace).toLowerCase();
  if (operation === "inventory") {
    const documents = await inventory(tenant);
    console.log([...documents].map(([team, revision]) => ({ team, revision })));

    return;
  }

  const id = z.uuid().parse(target);
  if (operation === "resume") {
    await runErasure(tenant, id);
    console.log("Workspace erasure completed");

    return;
  }

  const connectionString = z
    .url({ protocol: /^postgres(ql)?$/ })
    .parse(process.env.ERASURE_OPERATOR_URL);

  const client = new Client({ connectionString });
  await client.connect();
  try {
    if (operation === "preview") {
      console.log(await previewConversation(client, tenant, id));
    } else if (operation === "erase") {
      const request = await eraseConversation(client, tenant, id, confirmation);
      console.log(
        "Conversation removed. Memory review required for request",
        request,
      );
    } else if (operation === "review") {
      const review: unknown = JSON.parse(await readFile(confirmation, "utf8"));
      await reviewConversation(client, tenant, id, review);
      console.log("Conversation erasure completed");
    } else {
      throw Error("Unknown operation");
    }
  } finally {
    await client.end();
  }
}

main().catch(() => {
  console.error(
    "Erasure command failed. Verify the scope, permissions and current revisions.",
  );

  process.exitCode = 1;
});
