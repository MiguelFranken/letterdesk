import { randomBytes } from "node:crypto";

import { test, assert, vi } from "vitest";

import { configSchema, resendAdapter } from "@/lib/channels/resend";
import { seal, unseal } from "@/lib/workspace/vault";

test("channel ciphertext binds the tenant and adapter, and summaries omit credentials", () => {
  vi.stubEnv("VAULT_KEY", randomBytes(32).toString("hex"));
  const data = configSchema.parse({
    apiKey: "re_" + "x".repeat(28),
    mode: "bridge",
    address: "inbox@example.org",
    secret: "y".repeat(48),
  });

  const ciphertext = seal("one", "resend", data);
  assert.notStrictEqual(ciphertext, seal("one", "resend", data));
  assert.deepEqual(data, unseal("one", "resend", ciphertext));
  assert.throws(() => unseal("two", "resend", ciphertext));
  assert.throws(() => unseal("one", "instagram", ciphertext));
  const summary = resendAdapter.summary(data, true, "v1");
  assert.ok(!("apiKey" in summary || "secret" in summary));
  assert.strictEqual(
    configSchema.safeParse({ ...data, secret: "" }).success,
    false,
  );

  assert.strictEqual(
    configSchema.safeParse({ ...data, mode: "webhook" }).success,
    false,
  );

  assert.strictEqual(
    configSchema.safeParse({ ...data, mode: "manual", secret: "" }).success,
    true,
  );
});
