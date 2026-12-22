import type { RiderSettings } from "@/lib/rider-settings";
import { movingHeartRate, peakMean } from "./heart";
import { restingMask } from "./metrics";
import { encodeTrack } from "./track";
import type { RideStreams } from "./types";
import { HEART_RATE_ZONES, movingOnly, zoneBreakdown } from "./zones";

/**
 * What the season-wide screens need from a ride, beyond its headline figures.
 *
 * Kept on the browser's summary only. The server and the phone never ask for
 * these, and the browser holds every ride's samples to derive them from.
 */
export interface RideDetails {
  /** Highest mean heart rate by window, seconds → bpm. Too-long windows absent. */
  peakHr: Record<number, number>;
  /** Fastest time over a distance, metres → elapsed seconds. */
  bestTimes: Record<number, number>;
  /** Moving seconds in each heart-rate zone, or null without a threshold. */
  hrZoneSeconds: number[] | null;
  /** Encoded polyline of the route, or null when the ride has no positions. */
  track: string | null;
}

export const PEAK_HR_WINDOWS = [10, 60, 300, 600, 1200, 1800, 3600];
export const BEST_TIME_DISTANCES = [1000, 5000, 10_000, 20_000, 40_000, 80_000, 160_934];

/** Fastest elapsed time to cover `metres`, stops included, or null if too short. */
export function bestTime(
  time: ArrayLike<number>,
  distance: ArrayLike<number>,
  metres: number,
): number | null {
  const n = distance.length;
  if (n < 2 || distance[n - 1] - distance[0] < metres) return null;
  let best = Infinity;
  let start = 0;
  for (let end = 1; end < n; end++) {
    while (start + 1 < end && distance[end] - distance[start + 1] >= metres) start++;
    const covered = distance[end] - distance[start];
    if (covered < metres) continue;
    // Start part-way into the first step, so the effort is exactly `metres`.
    const step = distance[start + 1] - distance[start];
    const skipped = step > 0 ? ((covered - metres) / step) * (time[start + 1] - time[start]) : 0;
    best = Math.min(best, time[end] - time[start] - skipped);
  }
  return Number.isFinite(best) && best > 0 ? best : null;
}

export function rideDetails(streams: RideStreams, settings: RiderSettings): RideDetails {
  const { time, distance, heartrate, paused, latlng } = streams;
  const peakHr: Record<number, number> = {};
  let hrZoneSeconds: number[] | null = null;
  if (heartrate) {
    const moving = movingHeartRate(
      heartrate,
      restingMask(distance, time, paused, distance.length),
      paused,
    );
    for (const window of PEAK_HR_WINDOWS) {
      const peak = peakMean(moving, window);
      if (peak !== null) peakHr[window] = peak;
    }
    if (settings.lthr > 0) {
      hrZoneSeconds = zoneBreakdown(
        movingOnly(heartrate, distance, time, paused),
        settings.lthr,
        HEART_RATE_ZONES,
        "bpm",
      ).map((z) => z.seconds);
    }
  }
  const bestTimes: Record<number, number> = {};
  for (const metres of BEST_TIME_DISTANCES) {
    const best = bestTime(time, distance, metres);
    if (best !== null) bestTimes[metres] = best;
  }
  return { peakHr, bestTimes, hrZoneSeconds, track: encodeTrack(latlng) };
}
