import { del, list } from "@vercel/blob";
import { z } from "zod";

import {
  configured,
  memoryText,
  readDocument,
  writeDocument,
} from "../agent/memory";

function prefix(tenant: string) {
  if (!configured()) {
    throw Error("Memory storage unavailable");
  }

  return "memory/v1/" + z.uuid().parse(tenant) + "/";
}

export async function removeMemory(tenant: string) {
  // Include previously removed teams. A fresh listing verifies absence
  // and lets retries skip completed batches without persisting Blob URLs.
  const scope = prefix(tenant);
  for (let batch = 0; batch < 100; batch++) {
    const { blobs, hasMore } = await list({
      prefix: scope,
      limit: 100,
      abortSignal: AbortSignal.timeout(5000),
    });

    if (blobs.some((blob) => !blob.pathname.startsWith(scope))) {
      throw Error("Unexpected memory path");
    }

    if (!blobs.length && !hasMore) {
      return;
    }

    await del(
      blobs.map((blob) => blob.pathname),
      {
        abortSignal: AbortSignal.timeout(5000),
      },
    );
  }

  throw Error("Memory deletion incomplete");
}

const reviews = z.array(
  z.strictObject({
    team: z.uuid(),
    revision: z.string().min(1),
    text: memoryText,
  }),
);

export async function inventory(tenant: string) {
  const scope = prefix(tenant);
  const documents = new Map<string, string>();
  let cursor: string | undefined;
  do {
    const page = await list({
      prefix: scope,
      cursor,
      abortSignal: AbortSignal.timeout(5000),
    });

    for (const blob of page.blobs) {
      const team = z.uuid().parse(blob.pathname.slice(scope.length, -5));
      if (blob.pathname !== scope + team + ".json") {
        throw Error("Unexpected memory path");
      }

      documents.set(team, blob.etag);
    }

    if (page.hasMore && !page.cursor) {
      throw Error("Memory listing incomplete");
    }

    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);

  return documents;
}

export async function redactMemory(
  tenant: string,
  ids: Array<string>,
  input: unknown,
) {
  const reviewed = reviews.parse(input);
  const documents = await inventory(tenant);
  if (
    new Set(reviewed.map((item) => item.team)).size !== reviewed.length ||
    documents.size !== reviewed.length ||
    reviewed.some(({ team, revision }) => documents.get(team) !== revision)
  ) {
    throw Error("Review all current memory revisions");
  }

  const removed = new Set(ids);
  for (const { team, revision, text } of reviewed) {
    const before = await readDocument(tenant, team);
    if (before.revision !== revision) {
      throw Error("Memory changed");
    }

    const recent = before.recent.filter((id) => !removed.has(id));
    if (text !== before.text || recent.length !== before.recent.length) {
      const saved = await writeDocument(tenant, team, {
        text,
        recent,
        revision,
      });

      documents.set(team, saved);
    }
  }

  const after = await inventory(tenant);
  if (
    documents.size !== after.size ||
    [...documents].some(([team, revision]) => after.get(team) !== revision)
  ) {
    throw Error("Memory verification failed");
  }
}
