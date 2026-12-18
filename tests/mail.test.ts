import test from "node:test";
import assert from "node:assert/strict";
import { address, parentId, subjectLine, replyHeaders } from "../lib/mail";
test("parse a single recipient", () => {
  assert.equal(address("Alex <Alex@example.org>"), "alex@example.org");
  assert.throws(() => address("a@example.org,b@example.org"));
});
test("threading", () => {
  const id = parentId({ "In-Reply-To": "<a@example.org>" });
  assert.deepEqual(replyHeaders(id), { "In-Reply-To": id, References: id });
  assert.equal(replyHeaders("abc\r\nBcc: other"), undefined);
  assert.equal(subjectLine("Re: Hello"), "Re: Hello");
  assert.equal(subjectLine("Hello"), "Re: Hello");
});
