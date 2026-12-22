import { restingMask } from "@/lib/analysis/metrics";

export interface GapSamples {
  time: ArrayLike<number>;
  /** Cumulative metres. */
  distance: ArrayLike<number>;
  paused?: Uint8Array;
}

/** Evenly spaced along the shorter ride. */
export interface TimeGap {
  metres: number[];
  /** First ride's moving time minus the second's. Above zero, the first is behind. */
  seconds: number[];
}

const POINTS = 300;

/** Cumulative time spent moving, so a coffee stop does not count against a ride. */
function movingClock(s: GapSamples): Float64Array {
  const n = s.distance.length;
  const resting = restingMask(s.distance, s.time, s.paused, n);
  const clock = new Float64Array(n);
  for (let i = 1; i < n; i++) clock[i] = clock[i - 1] + (resting[i] ? 0 : s.time[i] - s.time[i - 1]);
  return clock;
}

/** Moving time when the ride first reached `metres`. */
function clockAt(distance: ArrayLike<number>, clock: Float64Array, metres: number): number {
  let lo = 0;
  let hi = distance.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (distance[mid] < metres) lo = mid + 1;
    else hi = mid;
  }
  if (lo === 0) return clock[0];
  const before = distance[lo - 1];
  return clock[lo - 1] + ((metres - before) / (distance[lo] - before)) * (clock[lo] - clock[lo - 1]);
}

/** How far ahead or behind one ride was of another, over distance. Null without a distance to compare. */
export function timeGap(a: GapSamples, b: GapSamples): TimeGap | null {
  const length = (s: GapSamples) => s.distance[s.distance.length - 1] - s.distance[0];
  const total = Math.min(length(a), length(b));
  if (!(total > 0)) return null;
  const [clockA, clockB] = [movingClock(a), movingClock(b)];
  const metres = Array.from({ length: POINTS + 1 }, (_, k) => (total * k) / POINTS);
  return {
    metres,
    seconds: metres.map(
      (m) =>
        clockAt(a.distance, clockA, a.distance[0] + m) -
        clockAt(b.distance, clockB, b.distance[0] + m),
    ),
  };
}
