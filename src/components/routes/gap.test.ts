import { describe, expect, test } from "vitest";
import { timeGap, type GapSamples } from "./gap";

/** One sample a second: ridden at `speeds[i]` m/s, flagged paused where `stops` says. */
function ride(speeds: number[], stops: number[] = []): GapSamples {
  const distance = [0];
  for (const v of speeds) distance.push(distance[distance.length - 1] + v);
  return {
    time: distance.map((_, i) => i),
    distance,
    paused: Uint8Array.from(distance, (_, i) => (stops.includes(i) ? 1 : 0)),
  };
}

describe("timeGap", () => {
  test("a ride at twice the speed finishes half the time ahead", () => {
    const fast = ride(Array(100).fill(10));
    const slow = ride(Array(200).fill(5));
    const gap = timeGap(slow, fast)!;
    expect(gap.metres[0]).toBe(0);
    expect(gap.seconds[0]).toBe(0);
    expect(gap.metres.at(-1)).toBe(1000);
    // 200 s against 100 s over the same kilometre.
    expect(gap.seconds.at(-1)).toBeCloseTo(100, 6);
    // Half way: 100 s against 50 s.
    expect(gap.seconds[150]).toBeCloseTo(50, 6);
  });

  test("a stop does not count against the ride that made it", () => {
    const steady = ride(Array(100).fill(10));
    // The same ride with a 60 s stop at 500 m, recorded as paused.
    const stopped = ride([...Array(50).fill(10), ...Array(60).fill(0), ...Array(50).fill(10)], [
      ...Array.from({ length: 60 }, (_, i) => 51 + i),
    ]);
    const gap = timeGap(stopped, steady)!;
    expect(Math.max(...gap.seconds.map(Math.abs))).toBeLessThan(1);
  });

  test("a stop the device did not flag is found from the distance", () => {
    const steady = ride(Array(100).fill(10));
    const stopped = ride([...Array(50).fill(10), ...Array(60).fill(0), ...Array(50).fill(10)]);
    expect(Math.abs(timeGap(stopped, steady)!.seconds.at(-1)!)).toBeLessThan(1);
  });

  test("compares over the shorter of the two", () => {
    const gap = timeGap(ride(Array(100).fill(10)), ride(Array(50).fill(10)))!;
    expect(gap.metres.at(-1)).toBe(500);
  });

  test("measures from where each ride starts, not from zero", () => {
    const late = ride(Array(100).fill(10));
    late.distance = Array.from(late.distance, (d) => d + 500);
    const gap = timeGap(late, ride(Array(100).fill(10)))!;
    expect(gap.metres.at(-1)).toBe(1000);
    expect(Math.max(...gap.seconds.map(Math.abs))).toBeLessThan(1e-6);
  });

  test("has nothing to compare when a ride never moved", () => {
    expect(timeGap(ride([0, 0, 0]), ride([5, 5]))).toBeNull();
  });
});
