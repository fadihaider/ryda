import type { RiderSettings } from "@/lib/rider-settings";

/**
 * Training load from heart rate.
 *
 * Heart rate is measured; power here is modelled, and its absolute scale is
 * uncalibrated. So when a ride has a heart-rate channel and the rider has set a
 * threshold, heart rate decides the load and estimated power is shown beside it.
 *
 * The figure is hrTSS: Banister's TRIMP — time, weighted by how far into the
 * heart-rate reserve it was spent, exponentially — divided by what one hour at
 * threshold would score, times 100. The normalisation puts it on the same scale
 * as the power-based load, so the two can stand in for each other on one curve.
 */

export interface HeartProfile {
  /** Lactate threshold heart rate, bpm. */
  lthr: number;
  maxHr: number;
  restingHr: number;
  sex: "M" | "F";
}

/** Threshold as a fraction of maximum, for a rider who has not set a maximum. */
const LTHR_OF_MAX = 0.9;

/** Null until a threshold is set: nothing here means anything without one. */
export function heartProfile(settings: RiderSettings): HeartProfile | null {
  if (!(settings.lthr > 0)) return null;
  return {
    lthr: settings.lthr,
    maxHr: Math.max(settings.maxHr || Math.round(settings.lthr / LTHR_OF_MAX), settings.lthr + 1),
    restingHr: settings.restingHr,
    sex: settings.sex,
  };
}

const HR_FLOOR = 35;
const HR_CEILING = 220;
const MAX_RISE_BPM_PER_S = 5;
/** A new level held this long is real, however abruptly it arrived. */
const RESYNC_AFTER_S = 120;
/** After this long without data, whatever comes next is a fresh start. */
const RESET_AFTER_S = 10;

/**
 * Heart rate with implausible samples replaced by NaN.
 *
 * A strap loses contact or locks onto cadence, and either shows up as a jump no
 * heart makes. Expects this app's uniform 1 Hz grid, where a recording pause is
 * flagged filler rather than a gap in time.
 */
export function filterHeartRate(
  heartrate: ArrayLike<number>,
  paused?: ArrayLike<number>,
): Float32Array {
  const out = new Float32Array(heartrate.length).fill(NaN);
  let reference: number | null = null;
  let since = 0;
  let rejectedFor = 0;
  for (let i = 0; i < heartrate.length; i++) {
    const v = heartrate[i];
    since++;
    if (paused?.[i] || !(v >= HR_FLOOR && v <= HR_CEILING)) continue;

    const plausible =
      reference === null ||
      since > RESET_AFTER_S ||
      Math.abs(v - reference) <= MAX_RISE_BPM_PER_S * Math.min(4, since) + 3;
    if (!plausible && ++rejectedFor <= RESYNC_AFTER_S) {
      // Data is still arriving, so this is not the gap that resets tracking.
      since = Math.min(since, RESET_AFTER_S);
      continue;
    }
    reference = v;
    since = 0;
    rejectedFor = 0;
    out[i] = v;
  }
  return out;
}

/** Valid heart rate while the bike was moving, one value per second. */
export function movingHeartRate(
  heartrate: ArrayLike<number>,
  resting: ArrayLike<number>,
  paused?: ArrayLike<number>,
): Float32Array {
  return filterHeartRate(heartrate, paused).filter((v, i) => !resting[i] && !Number.isNaN(v));
}

function trimpRate(hr: number, p: HeartProfile): number {
  const reserve = Math.min(1, Math.max(0, (hr - p.restingHr) / (p.maxHr - p.restingHr)));
  return reserve * Math.exp((p.sex === "F" ? 1.67 : 1.92) * reserve);
}

/** Below this share of the ride, too little heart rate survives to speak for it. */
const MIN_COVERAGE = 0.5;

/**
 * hrTSS for a ride, or null when heart rate covers too little of it.
 *
 * `movingSeconds` is the whole ride's moving time. Dropouts are filled at the
 * average of what was recorded: a strap that slipped for ten minutes did not
 * make the ride ten minutes easier.
 */
export function heartRateLoad(
  moving: ArrayLike<number>,
  movingSeconds: number,
  profile: HeartProfile,
): number | null {
  if (moving.length === 0 || moving.length < movingSeconds * MIN_COVERAGE) return null;
  let sum = 0;
  for (let i = 0; i < moving.length; i++) sum += trimpRate(moving[i], profile);
  const seconds = Math.max(movingSeconds, moving.length);
  return ((sum / moving.length) * seconds * 100) / (3600 * trimpRate(profile.lthr, profile));
}

/** A window with more of it missing than this says nothing about its mean. */
const MAX_MISSING = 0.1;

/**
 * Highest mean over any `window` consecutive seconds, or null when none is
 * complete enough. Missing seconds are NaN and keep their place: two hard blocks
 * either side of a café stop are not one long effort.
 */
export function peakMean(values: ArrayLike<number>, window: number): number | null {
  let sum = 0;
  let count = 0;
  let best: number | null = null;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isNaN(values[i])) {
      sum += values[i];
      count++;
    }
    const out = values[i - window];
    if (i >= window && !Number.isNaN(out)) {
      sum -= out;
      count--;
    }
    if (i + 1 >= window && count >= window * (1 - MAX_MISSING)) {
      best = Math.max(best ?? 0, sum / count);
    }
  }
  return best;
}

/** How far back a hard effort still says something about today's threshold. */
const SUGGESTION_WINDOW_DAYS = 120;

export interface HeartSuggestion {
  lthr: number | null;
  maxHr: number | null;
}

/**
 * Threshold and maximum heart rate, as the rides themselves suggest them.
 *
 * Threshold is the better of 95% of the best twenty minutes and the best full
 * hour. Both only find what was ridden: with no hard effort in the window the
 * figure is a floor, which is why it is offered and never applied.
 */
export function suggestHeartRates(
  rides: { localDate: string; peakHr: Record<number, number> }[],
  today: string,
): HeartSuggestion {
  const from = Date.parse(today) - SUGGESTION_WINDOW_DAYS * 86_400_000;
  let lthr = 0;
  let maxHr = 0;
  for (const { localDate, peakHr } of rides) {
    maxHr = Math.max(maxHr, peakHr[10] ?? 0);
    if (Date.parse(localDate) < from) continue;
    lthr = Math.max(lthr, 0.95 * (peakHr[1200] ?? 0), peakHr[3600] ?? 0);
  }
  return { lthr: lthr ? Math.round(lthr) : null, maxHr: maxHr ? Math.round(maxHr) : null };
}
