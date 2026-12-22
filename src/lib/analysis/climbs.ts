import { filterHeartRate } from "./heart";
import { restingMask } from "./metrics";
import { movingAverage } from "./signal";
import type { RideStreams } from "./types";

/**
 * The climbs in a ride.
 *
 * Found on altitude against distance, not time, so a slow climb and a fast one
 * over the same hill are the same shape.
 */

const STEP_M = 10;
/** 15 points of 10 m: a 150 m window. */
const SMOOTH_HALF_WINDOW = 7;
const MIN_LENGTH_M = 500;
const MIN_GAIN_M = 30;
const MIN_GRADE = 3;

export interface Climb {
  /** Sample indices into the ride's streams. */
  from: number;
  to: number;
  startMeters: number;
  lengthMeters: number;
  gainMeters: number;
  /** Percent. */
  meanGrade: number;
  /** Steepest 200 m, percent. */
  maxGrade: number;
  movingSeconds: number;
  /** Vertical metres per hour. */
  vam: number;
  meanHeartRate: number | null;
  meanPower: number;
}

/** Valley-to-top spans, riding over dips of up to 10 m or a quarter of the gain. */
function spans(h: ArrayLike<number>): [number, number][] {
  const out: [number, number][] = [];
  let low = 0;
  let high = 0;
  for (let i = 1; i < h.length; i++) {
    if (h[i] >= h[high]) {
      high = i;
    } else if (h[high] - h[i] > Math.max(10, 0.25 * (h[high] - h[low]))) {
      if (high > low) out.push([low, high]);
      low = high = i;
    } else if (h[i] < h[low]) {
      low = high = i;
    }
  }
  if (high > low) out.push([low, high]);
  // The climb is the slope, without the flat road before it or along the top.
  return out.map(([a, b]) => {
    const gain = h[b] - h[a];
    let start = a;
    for (let i = a; i < b; i++) if (h[i] <= h[a] + Math.max(3, 0.05 * gain)) start = i;
    let end = start;
    while (h[end] < h[b] - Math.max(1, 0.02 * gain)) end++;
    return [start, end];
  });
}

export function detectClimbs(streams: RideStreams, watts: ArrayLike<number>): Climb[] {
  const { distance, altitude, time, heartrate, paused } = streams;
  const n = distance.length;
  if (n < 10 || distance[n - 1] - distance[0] < MIN_LENGTH_M) return [];

  // Altitude every 10 m, and the first sample at or past each of those points.
  const sampleAt: number[] = [];
  const raw: number[] = [];
  for (let d = distance[0], i = 0; d <= distance[n - 1]; d += STEP_M) {
    while (i < n - 1 && distance[i] < d) i++;
    const span = i > 0 ? distance[i] - distance[i - 1] : 0;
    const f = span > 0 ? (d - distance[i - 1]) / span : 1;
    raw.push(i > 0 ? altitude[i - 1] + (altitude[i] - altitude[i - 1]) * f : altitude[0]);
    sampleAt.push(i);
  }
  const h = movingAverage(Float64Array.from(raw), SMOOTH_HALF_WINDOW);
  const resting = restingMask(distance, time, paused, n);
  const hr = heartrate ? filterHeartRate(heartrate, paused) : null;

  const climbs: Climb[] = [];
  for (const [a, b] of spans(h)) {
    const lengthMeters = (b - a) * STEP_M;
    const gainMeters = h[b] - h[a];
    const meanGrade = (gainMeters / lengthMeters) * 100;
    if (lengthMeters < MIN_LENGTH_M || gainMeters < MIN_GAIN_M || meanGrade < MIN_GRADE) continue;

    let maxGrade = meanGrade;
    for (let i = a; i + 20 <= b; i++) {
      maxGrade = Math.max(maxGrade, ((h[i + 20] - h[i]) / (20 * STEP_M)) * 100);
    }

    const from = sampleAt[a];
    const to = sampleAt[b];
    let movingSeconds = 0;
    let work = 0;
    let beats = 0;
    let beatSeconds = 0;
    for (let i = from + 1; i <= to; i++) {
      if (resting[i]) continue;
      movingSeconds++;
      work += watts[i];
      if (hr && !Number.isNaN(hr[i])) {
        beats += hr[i];
        beatSeconds++;
      }
    }
    if (movingSeconds === 0) continue;
    climbs.push({
      from,
      to,
      startMeters: a * STEP_M,
      lengthMeters,
      gainMeters,
      meanGrade,
      maxGrade,
      movingSeconds,
      vam: (gainMeters / movingSeconds) * 3600,
      meanHeartRate: beatSeconds > movingSeconds / 2 ? beats / beatSeconds : null,
      meanPower: work / movingSeconds,
    });
  }
  return climbs;
}
