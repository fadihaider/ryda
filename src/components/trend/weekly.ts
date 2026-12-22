import { HEART_RATE_ZONES } from "@/lib/analysis/zones";
import type { RideSummary } from "@/lib/store/rides";

/*
 * Calendar arithmetic is done on UTC day numbers, so a daylight-saving change
 * (a 23 or 25 hour local day) can never skip or repeat a day.
 */
const DAY_MS = 86_400_000;

/** Whole days since 1970-01-01 of a YYYY-MM-DD local calendar day. */
export function dayNumber(localDate: string): number {
  return Date.parse(`${localDate.slice(0, 10)}T00:00:00Z`) / DAY_MS;
}

function fromDayNumber(n: number): string {
  return new Date(n * DAY_MS).toISOString().slice(0, 10);
}

export function addDays(localDate: string, days: number): string {
  return fromDayNumber(dayNumber(localDate) + days);
}

/** The Monday of the ISO week holding `localDate`. */
export function weekStart(localDate: string): string {
  const n = dayNumber(localDate);
  // 1970-01-01 was a Thursday.
  return fromDayNumber(n - ((n + 3) % 7));
}

export type WeekRide = Pick<
  RideSummary,
  "localDate" | "distanceMeters" | "movingSeconds" | "elevationGainMeters" | "load" | "details"
>;

export interface Week {
  /** Monday, YYYY-MM-DD. */
  week: string;
  rides: number;
  distanceMeters: number;
  movingSeconds: number;
  elevationGainMeters: number;
  load: number;
  /** Moving seconds per heart-rate zone, from the rides that have them. */
  zoneSeconds: number[];
}

/** Every ISO week from `from`'s to `to`'s, empty weeks as zeros. `from` null starts at the first ride. */
export function weeklyTotals(rides: WeekRide[], from: string | null, to: string): Week[] {
  const upTo = rides.filter((r) => r.localDate <= to);
  const first = from ?? upTo.map((r) => r.localDate).sort()[0];
  if (!first) return [];
  // Whole weeks: a range that opens on a Thursday must not show half of one.
  const monday = weekStart(first);
  const start = dayNumber(monday);
  const count = (dayNumber(weekStart(to)) - start) / 7 + 1;
  const weeks: Week[] = Array.from({ length: count }, (_, i) => ({
    week: fromDayNumber(start + i * 7),
    rides: 0,
    distanceMeters: 0,
    movingSeconds: 0,
    elevationGainMeters: 0,
    load: 0,
    zoneSeconds: HEART_RATE_ZONES.map(() => 0),
  }));
  for (const r of upTo) {
    if (r.localDate < monday) continue;
    const w = weeks[(dayNumber(weekStart(r.localDate)) - start) / 7];
    w.rides++;
    w.distanceMeters += r.distanceMeters;
    w.movingSeconds += r.movingSeconds;
    w.elevationGainMeters += r.elevationGainMeters;
    w.load += r.load;
    r.details?.hrZoneSeconds?.forEach((s, i) => (w.zoneSeconds[i] += s));
  }
  return weeks;
}

/**
 * Mean of each value and those in the `windowDays` days before it. Null until
 * `minCount` values fall in the window. `days` must be ascending.
 */
export function trailingMean(
  days: number[],
  values: number[],
  windowDays = 42,
  minCount = 3,
): (number | null)[] {
  let start = 0;
  let sum = 0;
  return values.map((v, i) => {
    sum += v;
    while (days[i] - days[start] >= windowDays) sum -= values[start++];
    return i - start + 1 >= minCount ? sum / (i - start + 1) : null;
  });
}
