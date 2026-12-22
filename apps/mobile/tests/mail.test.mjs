import test from "node:test";
import assert from "node:assert/strict";
import { sample, history } from "../src/mail.ts";
import { client, readCookie } from "../src/transport.ts";

test("uses only the signed Letterdesk cookie and the configured origin", async () => {
  const origin = "https://mail.example.org";
  const cookie = "__Secure-letterdesk.session_token=signed%2Bvalue";
  assert.equal(
    readCookie(
      new Headers({
        "set-cookie": "other=1; Path=/, " + cookie + "; Secure; HttpOnly",
      }),
    ),
    cookie,
  );
  assert.equal(
    readCookie(
      new Headers({ "set-cookie": "otherletterdesk.session_token=bad" }),
    ),
    undefined,
  );
  let expired = false;
  const rpc = client(
    { origin, cookie },
    () => {
      expired = true;
    },
    async (url, init) => {
      assert.equal(url, origin + "/api/rpc/threads/list");
      assert.equal(init.headers.get("cookie"), cookie);
      assert.equal(init.headers.get("origin"), origin);
      assert.equal(init.method, "POST");
      if (JSON.parse(init.body).json.state === "settled")
        return new Response(null, { status: 401 });
      return Response.json({ json: { items: [], nextCursor: null } });
    },
  );
  assert.deepEqual(await rpc.threads.list({ state: "open" }), {
    items: [],
    nextCursor: null,
  });
  assert.equal(expired, false);
  await assert.rejects(rpc.threads.list({ state: "settled" }));
  assert.equal(expired, true);
});
test("joins long messages without modifying cached pages or repeating chunks", async () => {
  const [mail] = (await sample().messages.list({ threadId: "Leo" })).items;
  const first = { ...mail, body: "🙂", truncated: true };
  const second = { ...mail, body: " ok", offset: 1 };
  const [result] = history([first, second, second]);
  assert.equal(result.body, "🙂 ok");
  assert.equal(result.truncated, false);
  assert.equal(first.body, "🙂");
});
test("sample triage and replies are isolated from other sessions", async () => {
  const api = sample();
  const { id: threadId, receivedDigest } = await api.threads.get({
    threadId: "Mira",
  });
  await api.threads.setSettled({ threadId, receivedDigest, settled: true });
  assert.equal((await api.threads.list({ state: "open" })).items.length, 1);
  await api.threads.setSettled({ threadId, receivedDigest, settled: false });
  const input = {
    threadId,
    sourceId: threadId,
    text: "Welcome!",
    requestId: "sample",
  };
  await api.drafts.create(input);
  await assert.rejects(api.drafts.create(input), { code: "CONFLICT" });
  assert.equal((await api.threads.get({ threadId })).needsReply, true);
  await api.messages.reply(input);
  assert.equal((await api.threads.get({ threadId })).needsReply, false);
  assert.equal((await sample().threads.get({ threadId })).needsReply, true);
});
