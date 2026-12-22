import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/rider-settings";
import {
  filterHeartRate,
  heartProfile,
  heartRateLoad,
  movingHeartRate,
  peakMean,
  suggestHeartRates,
} from "./heart";

const profile = heartProfile({ ...DEFAULT_SETTINGS, lthr: 165, maxHr: 185, restingHr: 50 })!;
const steady = (bpm: number, seconds: number) => new Float32Array(seconds).fill(bpm);

describe("heartRateLoad", () => {
  test("an hour at threshold is 100, by definition", () => {
    expect(heartRateLoad(steady(165, 3600), 3600, profile)).toBeCloseTo(100, 5);
  });

  test("grows in step with time and faster than heart rate", () => {
    const easy = heartRateLoad(steady(130, 3600), 3600, profile)!;
    expect(heartRateLoad(steady(130, 7200), 7200, profile)).toBeCloseTo(2 * easy, 5);
    expect(easy).toBeLessThan((100 * 130) / 165);
  });

  test("a strap that slipped does not make the ride easier", () => {
    const whole = heartRateLoad(steady(150, 3600), 3600, profile)!;
    expect(heartRateLoad(steady(150, 3000), 3600, profile)).toBeCloseTo(whole, 5);
  });

  test("too little heart rate says nothing", () => {
    expect(heartRateLoad(steady(150, 1700), 3600, profile)).toBeNull();
    expect(heartRateLoad(new Float32Array(), 0, profile)).toBeNull();
  });
});

describe("heartProfile", () => {
  test("needs a threshold", () => {
    expect(heartProfile(DEFAULT_SETTINGS)).toBeNull();
  });

  test("keeps the maximum above the threshold, whatever was entered", () => {
    expect(heartProfile({ ...DEFAULT_SETTINGS, lthr: 170, maxHr: 0 })!.maxHr).toBe(189);
    expect(heartProfile({ ...DEFAULT_SETTINGS, lthr: 170, maxHr: 160 })!.maxHr).toBe(171);
  });
});

describe("filterHeartRate", () => {
  test("drops a spike and keeps what surrounds it", () => {
    const hr = steady(140, 60);
    hr.fill(210, 20, 25);
    const out = filterHeartRate(hr);
    expect([...out.subarray(20, 25)].every(Number.isNaN)).toBe(true);
    expect(out[19]).toBe(140);
    expect(out[25]).toBe(140);
  });

  test("accepts a new level that lasts", () => {
    const hr = steady(90, 600);
    hr.fill(150, 60);
    expect(filterHeartRate(hr)[599]).toBe(150);
  });

  test("drops zeros and paused samples", () => {
    const hr = steady(140, 10);
    hr[3] = 0;
    const paused = new Uint8Array(10);
    paused[7] = 1;
    const out = filterHeartRate(hr, paused);
    expect(out[3]).toBeNaN();
    expect(out[7]).toBeNaN();
    expect(movingHeartRate(hr, new Uint8Array(10), paused)).toHaveLength(8);
  });
});

test("peakMean finds the best window, and none that does not fit", () => {
  expect(peakMean([1, 2, 9, 9, 1], 2)).toBe(9);
  expect(peakMean([1, 2], 3)).toBeNull();
});

test("peakMean does not join two efforts across a stop", () => {
  const values = [...Array(600).fill(170), ...Array(1200).fill(NaN), ...Array(600).fill(170)];
  expect(peakMean(values, 600)).toBe(170);
  expect(peakMean(values, 1200)).toBeNull();
  // A few lost seconds are no reason to discard the effort around them.
  values.fill(NaN, 100, 110);
  expect(peakMean(values, 300)).toBe(170);
});

describe("suggestHeartRates", () => {
  const hard = { 10: 188, 1200: 171, 3600: 160 };

  test("takes 95% of the best twenty minutes", () => {
    expect(suggestHeartRates([{ localDate: "2026-08-01", peakHr: hard }], "2026-08-20")).toEqual({
      lthr: 162,
      maxHr: 188,
    });
  });

  test("an old effort still sets the maximum but not the threshold", () => {
    expect(suggestHeartRates([{ localDate: "2025-08-01", peakHr: hard }], "2026-08-20")).toEqual({
      lthr: null,
      maxHr: 188,
    });
  });
});
