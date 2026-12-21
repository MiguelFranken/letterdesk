import { test, assert } from "vitest";
import { renderMail } from "@/lib/system-mail";

test("React Email renders HTML and plain text with trusted links", async () => {
  const base = "https://example.org";
  const verify = await renderMail({ kind: "verify", token: "testtoken" }, base);
  assert.match(verify.text, /testtoken/);
  const invite = await renderMail(
    { kind: "invite", code: "one-time", team: "<script>test<\/script>" },
    base,
  );
  assert.match(invite.text, /one-time/);
  assert.match(invite.html, /https:\/\/example.org\/#invite=one-time/);
  assert.notMatch(invite.html, /<script>/);
});
