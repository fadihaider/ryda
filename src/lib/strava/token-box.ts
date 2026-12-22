import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Encryption for Strava tokens at rest.
 *
 * A refresh token is standing access to a rider's whole Strava history, so a
 * leaked database dump must not be enough to use one. AES-256-GCM with a key
 * that lives only in the environment (`STRAVA_TOKEN_KEY`, 32 bytes base64).
 *
 * Stored form: `v1.<iv>.<tag>.<ciphertext>`, base64url. A value without the
 * prefix is a token from before this existed; it is read as it is, and becomes
 * encrypted the next time it is written.
 */
const PREFIX = "v1.";

function key(): Buffer {
  const bytes = Buffer.from(process.env.STRAVA_TOKEN_KEY ?? "", "base64");
  if (bytes.length !== 32) {
    throw new Error("STRAVA_TOKEN_KEY must be 32 bytes, base64. Make one with: openssl rand -base64 32");
  }
  return bytes;
}

/**
 * Throws unless tokens can be stored.
 *
 * Call before asking Strava for new ones: issuing a refresh token kills the
 * old one, so finding out afterwards that it cannot be saved loses the connection.
 */
export function requireTokenKey(): void {
  key();
}

export function sealToken(token: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const body = Buffer.concat([cipher.update(token, "utf8"), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), body].map((b) => b.toString("base64url")).join(".");
}

export function openToken(stored: string): string {
  if (!stored.startsWith(PREFIX)) return stored;
  const [iv, tag, body] = stored
    .slice(PREFIX.length)
    .split(".")
    .map((part) => Buffer.from(part, "base64url"));
  const decipher = createDecipheriv("aes-256-gcm", key(), iv, { authTagLength: 16 });
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(body), decipher.final()]).toString("utf8");
}
