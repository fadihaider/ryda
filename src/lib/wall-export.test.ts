import { describe, expect, it } from "vitest";
import { edmontonToday, rideRevision, wallKeyAccepted } from "./wall-export";

const KEY = "k".repeat(32);

describe("wallKeyAccepted", () => {
  it("accepts the exact key, and only as a Bearer token", () => {
    expect(wallKeyAccepted(`Bearer ${KEY}`, KEY)).toBe(true);
    expect(wallKeyAccepted(KEY, KEY)).toBe(false);
    expect(wallKeyAccepted(`Basic ${KEY}`, KEY)).toBe(false);
  });

  it("is closed when the key is unset, empty or under 32 characters", () => {
    const short = "k".repeat(31);
    expect(wallKeyAccepted(`Bearer ${short}`, short)).toBe(false);
    expect(wallKeyAccepted("Bearer ", "")).toBe(false);
    expect(wallKeyAccepted(`Bearer ${KEY}`, undefined)).toBe(false);
    expect(wallKeyAccepted(null, KEY)).toBe(false);
  });

  it("rejects a near miss and a different length", () => {
    expect(wallKeyAccepted(`Bearer ${"k".repeat(31)}x`, KEY)).toBe(false);
    expect(wallKeyAccepted(`Bearer ${KEY}k`, KEY)).toBe(false);
  });
});

describe("Edmonton time", () => {
  it("reads the rider's day, not the UTC one", () => {
    // 03:00 UTC on the 22nd is the evening of the 21st in Edmonton (UTC-7).
    expect(edmontonToday(new Date("2026-12-22T03:00:00Z"))).toBe("2026-12-21");
    expect(edmontonToday(new Date("2026-07-22T03:00:00Z"))).toBe("2026-07-21");
  });
});

describe("rideRevision", () => {
  const base = {
    updatedAt: new Date("2026-12-20T20:00:00Z"),
    analysisKey: "a",
    sampleCount: 100,
    load: 50,
    loadSource: "power",
    effortsSyncedAt: null,
  };

  it("is stable, and moves when the samples or figures do", () => {
    expect(rideRevision(base)).toBe(rideRevision({ ...base }));
    for (const change of [
      { updatedAt: new Date("2026-12-21T00:00:00Z") },
      { analysisKey: "b" },
      { sampleCount: 101 },
      { load: 50.5 },
    ]) {
      expect(rideRevision({ ...base, ...change })).not.toBe(rideRevision(base));
    }
  });
});
