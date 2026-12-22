import { createHash, timingSafeEqual } from "node:crypto";
import type { LoadSource } from "@/lib/analysis/metrics";

/**
 * What the wall display is allowed to know.
 *
 * The wall is a private screen on another machine that mirrors one rider's
 * rides, read-only, on a timer. It authenticates with its own key rather than a
 * session, so the key opens exactly one route and nothing else in the app, and
 * everything it receives is shaped here, field by field, rather than passed
 * through from a table. A column added to `rides` tomorrow stays private until
 * somebody adds it to this list on purpose.
 */

/** Shortest key accepted, so an unset or placeholder variable cannot open the route. */
export const MIN_KEY_LENGTH = 32;

/** The wall's own timezone: "today" is the rider's day, not the server's UTC one. */
export const WALL_TIMEZONE = "America/Edmonton";

/**
 * Whether the request carries the wall key. Constant-time, and closed when the
 * variable is unset or too short to be a real secret.
 */
export function wallKeyAccepted(header: string | null, expected: string | undefined): boolean {
  if (!expected || expected.length < MIN_KEY_LENGTH) return false;
  const given = /^Bearer (.+)$/.exec(header ?? "")?.[1];
  if (!given) return false;
  // Hashed first so the comparison is over equal-length buffers, and the key's
  // length is not what a timing probe learns.
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

const edmontonDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: WALL_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Today in Edmonton, `YYYY-MM-DD`. */
export function edmontonToday(now = new Date()): string {
  const p = Object.fromEntries(edmontonDate.formatToParts(now).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}

/** The columns a ride's revision is read from. */
export interface RevisionInput {
  updatedAt: Date;
  analysisKey: string | null;
  sampleCount: number;
  load: number;
  loadSource: string;
  effortsSyncedAt: Date | null;
}

/**
 * A short value that changes when a ride's samples or derived figures do.
 *
 * `updatedAt` moves on every write of the samples and on every recompute; the
 * analysis key, load and sample count are belt and braces for a write that
 * somehow kept the timestamp. Opaque by design: compare it, do not parse it.
 */
export function rideRevision(r: RevisionInput): string {
  const parts = [
    r.updatedAt.getTime(),
    r.analysisKey ?? "",
    r.sampleCount,
    r.load,
    r.loadSource,
    r.effortsSyncedAt?.getTime() ?? "",
  ];
  return createHash("sha256").update(parts.join("|")).digest("hex").slice(0, 16);
}

/** One ride as the wall receives it. Every field here was chosen. */
export interface WallRide {
  id: string;
  name: string;
  /** ISO 8601, UTC. */
  startedAt: string;
  /** The rider's own calendar day, as stored. */
  localDate: string;
  distanceMeters: number;
  movingSeconds: number;
  elapsedSeconds: number;
  elevationGainMeters: number;
  /** Distance over moving time. Derived: ryda stores no mean speed. */
  meanSpeedMetersPerSecond: number | null;
  /** Null when the ride has no heart-rate channel. */
  meanHeartRate: number | null;
  /** Unrounded. */
  load: number;
  loadSource: LoadSource;
  hasGps: boolean;
  samplesSynced: boolean;
  effortsSynced: boolean;
  revision: string;
}

export interface WallRideRow {
  id: string;
  name: string;
  startedAt: Date;
  localDate: string;
  durationSeconds: number;
  movingSeconds: number;
  distanceMeters: number;
  elevationGainMeters: number;
  meanHeartRate: number | null;
  load: number;
  loadSource: LoadSource;
  updatedAt: Date;
  analysisKey: string | null;
  sampleCount: number;
  hasStreams: boolean;
  hasGps: boolean;
  effortsSyncedAt: Date | null;
}

/** Picks the allowed fields, so a wider row can never leak one through. */
export function toWallRide(row: WallRideRow): WallRide {
  return {
    id: row.id,
    name: row.name,
    startedAt: row.startedAt.toISOString(),
    localDate: row.localDate,
    distanceMeters: row.distanceMeters,
    movingSeconds: row.movingSeconds,
    elapsedSeconds: row.durationSeconds,
    elevationGainMeters: row.elevationGainMeters,
    meanSpeedMetersPerSecond: row.movingSeconds > 0 ? row.distanceMeters / row.movingSeconds : null,
    meanHeartRate: row.meanHeartRate,
    load: row.load,
    loadSource: row.loadSource,
    hasGps: row.hasStreams && row.hasGps,
    samplesSynced: row.hasStreams,
    effortsSynced: row.effortsSyncedAt !== null,
    revision: rideRevision(row),
  };
}

/** One segment effort. Its place in the ride is a clock time, not a sample index. */
export interface WallEffort {
  rideId: string;
  segmentId: string;
  name: string;
  city: string | null;
  distanceMeters: number;
  /** Percent. */
  meanGrade: number;
  elapsedSeconds: number;
  /** The rider's wall-clock start of the effort, as Strava writes it. */
  startLocal: string;
}

export interface WallEffortRow {
  rideId: string;
  segmentId: string;
  name: string;
  city: string | null;
  distanceMeters: number;
  meanGrade: number;
  elapsedSeconds: number;
  startedAtLocal: string;
}

export function toWallEffort(row: WallEffortRow): WallEffort {
  return {
    rideId: row.rideId,
    segmentId: row.segmentId,
    name: row.name,
    city: row.city,
    distanceMeters: row.distanceMeters,
    meanGrade: row.meanGrade,
    elapsedSeconds: row.elapsedSeconds,
    startLocal: row.startedAtLocal,
  };
}
