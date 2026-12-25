import { test, assert } from "vitest";

import { renderMail, renderReply } from "./index";

test("React Email renders HTML and plain text with trusted links", async () => {
  const base = "https://example.org";
  const verify = await renderMail({ kind: "verify", token: "testtoken" }, base);
  assert.match(verify.text, /\/login#verify=testtoken/);
  const invite = await renderMail(
    { kind: "invite", code: "one-time", team: "<script>test</script>" },
    base,
  );

  assert.match(invite.text, /one-time/);
  assert.match(invite.html, /https:\/\/example.org\/login#invite=one-time/);
  assert.notMatch(invite.html, /<script>/);
});

test("customer replies preserve line breaks and escape HTML", async () => {
  const html = await renderReply("Hello\n<strong>world</strong>");
  assert.include(html, "white-space:pre-wrap");
  assert.include(html, "Hello\n&lt;strong&gt;world&lt;/strong&gt;");
});
