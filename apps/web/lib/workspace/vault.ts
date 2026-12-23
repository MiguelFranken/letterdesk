import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

import { z } from "zod";

function key() {
  return Buffer.from(
    z
      .string()
      .regex(/^[a-f0-9]{64}$/)
      .parse(process.env.VAULT_KEY),
    "hex",
  );
}

export function seal(tenant: string, kind: string, config: unknown) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), nonce);
  cipher.setAAD(Buffer.from([tenant, kind, "v1"].join(":")));
  const body = Buffer.concat([
    cipher.update(JSON.stringify(config), "utf8"),
    cipher.final(),
  ]);

  return Buffer.concat([nonce, cipher.getAuthTag(), body]).toString(
    "base64url",
  );
}

export function unseal(tenant: string, kind: string, encoded: string): unknown {
  const data = Buffer.from(encoded, "base64url");
  const decipher = createDecipheriv("aes-256-gcm", key(), data.subarray(0, 12));
  decipher.setAAD(Buffer.from([tenant, kind, "v1"].join(":")));
  decipher.setAuthTag(data.subarray(12, 28));

  return JSON.parse(
    Buffer.concat([
      decipher.update(data.subarray(28)),
      decipher.final(),
    ]).toString("utf8"),
  );
}
