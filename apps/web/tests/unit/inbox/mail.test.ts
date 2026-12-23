import { test, assert } from "vitest";

import { address, parentId, subjectLine, replyHeaders } from "@/lib/inbox/mail";

test("parse a single recipient", () => {
  assert.strictEqual(address("Alex <Alex@example.org>"), "alex@example.org");
  assert.throws(() => address("a@example.org,b@example.org"));
});

test("threading", () => {
  const id = parentId({ "In-Reply-To": "<a@example.org>" });
  assert.deepEqual(replyHeaders(id), { "In-Reply-To": id, References: id });
  assert.strictEqual(replyHeaders("abc\r\nBcc: other"), undefined);
  assert.strictEqual(subjectLine("Re: Hello"), "Re: Hello");
  assert.strictEqual(subjectLine("Hello"), "Re: Hello");
});
