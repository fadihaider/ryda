import type { RiderSettings } from "@/lib/rider-settings";
import { filterHeartRate, peakMean } from "./heart";
import { encodeTrack } from "./track";
import type { RideStreams } from "./types";
import { HEART_RATE_ZONES, movingOnly, zoneBreakdown } from "./zones";

/**
 * What the season-wide screens need from a ride, beyond its headline figures.
 *
 * Kept on the browser's summary only, because the browser holds every ride's
 * samples to derive them from. The phone gets one ride's peak heart rates with
 * that ride's streams instead.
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
  let best = Infinity;
  let start = 0;
  let end = 0;
  // The fastest stretch begins or ends on a sample, so try every one as each.
  for (let i = 0; i < n; i++) {
    while (end < n && distance[end] - distance[i] < metres) end++;
    if (end < n) best = Math.min(best, timeAt(time, distance, end, distance[i] + metres) - time[i]);
    while (start < i && distance[i] - distance[start] >= metres) start++;
    if (start > 0) best = Math.min(best, time[i] - timeAt(time, distance, start, distance[i] - metres));
  }
  return Number.isFinite(best) && best > 0 ? best : null;
}

/** When the ride was at `metres`, which lies in the step ending at sample `i`. */
function timeAt(time: ArrayLike<number>, distance: ArrayLike<number>, i: number, metres: number) {
  if (i === 0) return time[0];
  const step = distance[i] - distance[i - 1];
  const fraction = step > 0 ? (metres - distance[i - 1]) / step : 1;
  return time[i - 1] + fraction * (time[i] - time[i - 1]);
}

export function rideDetails(streams: RideStreams, settings: RiderSettings): RideDetails {
  const { time, distance, heartrate, paused, latlng } = streams;
  const peakHr: Record<number, number> = {};
  let hrZoneSeconds: number[] | null = null;
  if (heartrate) {
    const beats = filterHeartRate(heartrate, paused);
    for (const window of PEAK_HR_WINDOWS) {
      const peak = peakMean(beats, window);
      if (peak !== null) peakHr[window] = peak;
    }
    if (settings.lthr > 0) {
      hrZoneSeconds = zoneBreakdown(
        movingOnly(beats, distance, time, paused),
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
