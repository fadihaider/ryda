import { randomBytes } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openToken, sealToken } from "./token-box";

describe("token box", () => {
  beforeEach(() => vi.stubEnv("STRAVA_TOKEN_KEY", randomBytes(32).toString("base64")));
  afterEach(() => vi.unstubAllEnvs());

  it("round-trips, and never stores the token in the clear", () => {
    const sealed = sealToken("abc123");
    expect(sealed).not.toContain("abc123");
    expect(openToken(sealed)).toBe("abc123");
    expect(sealToken("abc123")).not.toBe(sealed);
  });

  it("reads tokens stored before encryption existed", () => {
    expect(openToken("0123456789abcdef")).toBe("0123456789abcdef");
  });

  it("rejects a tampered value and a different key", () => {
    const sealed = sealToken("abc123");
    const parts = sealed.split(".");
    parts[3] = Buffer.from("zzzzzz").toString("base64url");
    expect(() => openToken(parts.join("."))).toThrow();
    vi.stubEnv("STRAVA_TOKEN_KEY", randomBytes(32).toString("base64"));
    expect(() => openToken(sealed)).toThrow();
  });

  it("refuses to store anything without a key", () => {
    vi.stubEnv("STRAVA_TOKEN_KEY", "");
    expect(() => sealToken("abc123")).toThrow(/STRAVA_TOKEN_KEY/);
  });
});
