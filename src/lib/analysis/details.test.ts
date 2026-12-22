import { describe, expect, test } from "vitest";
import { DEFAULT_SETTINGS } from "@/lib/rider-settings";
import { analyseRide, analysisKey } from "./analyse";
import { detectClimbs } from "./climbs";
import { bestTime, rideDetails } from "./details";
import type { RideMeta, RideStreams } from "./types";

/** An hour at 6 m/s: flat, then `grade` percent from 6 km to 9 km, then flat. */
function ride(grade = 0): { streams: RideStreams; meta: RideMeta } {
  const n = 3601;
  const time = Float64Array.from({ length: n }, (_, i) => i);
  const distance = Float64Array.from(time, (t) => t * 6);
  const altitude = Float64Array.from(
    distance,
    (d) => 100 + (Math.min(3000, Math.max(0, d - 6000)) * grade) / 100,
  );
  return {
    streams: { time, distance, altitude, heartrate: new Float32Array(n).fill(150) },
    meta: { n, altitudeSource: "barometric" },
  };
}

describe("detectClimbs", () => {
  test("finds a climb where it is", () => {
    const { streams } = ride(6);
    const climbs = detectClimbs(streams, new Float32Array(3601).fill(200));
    expect(climbs).toHaveLength(1);
    const [c] = climbs;
    expect(c.startMeters).toBeGreaterThan(5900);
    expect(c.startMeters).toBeLessThan(6200);
    expect(c.gainMeters).toBeGreaterThan(165);
    expect(c.meanGrade).toBeCloseTo(6, 0);
    expect(c.vam).toBeCloseTo(6 * 0.06 * 3600, -2);
    expect(c.meanHeartRate).toBe(150);
    expect(c.meanPower).toBeCloseTo(200, 5);
  });

  test("a false flat is not a climb", () => {
    expect(detectClimbs(ride(2).streams, new Float32Array(3601))).toEqual([]);
  });
});

describe("bestTime", () => {
  test("is exact between samples", () => {
    expect(bestTime([0, 10, 20], [0, 100, 300], 100)).toBeCloseTo(5, 5);
  });

  test("may start between samples and finish on one", () => {
    expect(bestTime([0, 10, 20], [0, 300, 400], 200)).toBeCloseTo(20 / 3, 5);
    expect(bestTime([0, 10, 20, 30], [0, 100, 400, 500], 350)).toBeCloseTo(15, 5);
  });

  test("counts stops, and is null when the ride is too short", () => {
    expect(bestTime([0, 10, 60, 70], [0, 100, 100, 200], 200)).toBe(70);
    expect(bestTime([0, 10], [0, 100], 200)).toBeNull();
  });
});

describe("analyseRide", () => {
  const { streams, meta } = ride();
  const settings = { ...DEFAULT_SETTINGS, lthr: 150, maxHr: 180 };

  test("heart rate decides the load once there is a threshold", () => {
    const byHeart = analyseRide(streams, meta, settings);
    expect(byHeart.summary.loadSource).toBe("heart-rate");
    expect(byHeart.summary.load).toBeCloseTo(100, 0);

    const byPower = analyseRide(streams, meta, DEFAULT_SETTINGS);
    expect(byPower.summary.loadSource).toBe("power");
    expect(byPower.summary.load).toBe(byHeart.metrics.powerLoad);
  });

  test("the key follows the settings that matter", () => {
    expect(analysisKey(settings)).not.toBe(analysisKey({ ...settings, maxHr: 181 }));
    expect(analysisKey(settings)).toBe(analysisKey({ ...settings, configured: true }));
  });

  test("details carry zones only with a threshold", () => {
    const details = rideDetails(streams, settings);
    expect(details.peakHr[1200]).toBe(150);
    expect(details.bestTimes[10_000]).toBeCloseTo(10_000 / 6, 3);
    expect(details.hrZoneSeconds!.reduce((a, b) => a + b)).toBeGreaterThan(3590);
    expect(rideDetails(streams, DEFAULT_SETTINGS).hrZoneSeconds).toBeNull();
  });
});
