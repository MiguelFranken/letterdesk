import { setTimeout as delay } from "node:timers/promises";

const origin = "https://letterdesk-eight.vercel.app";
const expected = process.env.GITHUB_SHA;

async function check(path, status) {
  const response = await fetch(new URL(path, origin), {
    cache: "no-store",
    redirect: "manual",
    signal: AbortSignal.timeout(10_000),
  });

  await response.body?.cancel();
  if (response.status !== status) {
    throw Error(`${path} returned ${response.status}, expected ${status}`);
  }

  return response.headers;
}

async function smoke() {
  if (!expected || !/^[a-f0-9]{40}$/.test(expected)) {
    throw Error("Set GITHUB_SHA to the full release commit");
  }

  // A green release check precedes the production domain switch.
  const deadline = Date.now() + 240_000;
  do {
    const headers = await check("/api/inbox/revision", 401);
    if (headers.get("x-letterdesk-revision") === expected) {
      await Promise.all([check("/", 200), check("/docs", 200)]);
      console.log(
        "Verified production homepage, docs and inbox boundary",
        expected,
      );

      return;
    }

    await delay(5000);
  } while (Date.now() < deadline);

  throw Error("Production did not switch to the expected commit");
}

await smoke();
