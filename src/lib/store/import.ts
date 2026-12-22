import { analyseRide, analysisKey } from "@/lib/analysis/analyse";
import { rideDetails } from "@/lib/analysis/details";
import { buildPowerCurve } from "@/lib/analysis/curve";
import { isCycling } from "@/lib/ingest/sport";
import type { ParsedRide } from "@/lib/ingest/fit";
import type { RiderSettings } from "@/lib/rider-settings";
import { getStreams, listRides, saveRide, updateRideAnalysis, type SaveResult } from "./rides";

/**
 * Turn a parsed file into a stored ride.
 *
 * Metrics are computed once at import and denormalised onto the summary row so
 * the library and the trend chart never touch the sample streams. A season of
 * rides is tens of millions of samples; recomputing them to draw one line is
 * the difference between an instant chart and a spinner.
 */
export async function importRide(
  ride: ParsedRide,
  settings: RiderSettings,
): Promise<SaveResult> {
  // This is a ride analyser. Nearly half a real Strava export turned out to be
  // walks, and every one of them would otherwise be run through bicycle
  // physics and folded into the fitness curve as a meaningless number.
  if (!isCycling(ride.sport)) {
    throw new NotARideError(ride.sport);
  }

  const { watts, summary } = analyseRide(ride.streams, ride.meta, settings);

  // A file can be a valid, correctly-typed ride and still contain nothing
  // analysable — a TCX recorded with a heart-rate strap alone has timestamps
  // and beats but no distance at all. Storing it puts a row of zeros in the
  // library and a zero-load day on the fitness curve.
  if (summary.distanceMeters < MIN_ANALYSABLE_METRES) {
    throw new NoRideDataError(ride.name);
  }

  return saveRide({
    ride,
    // Cache the mean-maximal curve now so the power page is an element-wise max
    // over small arrays instead of a re-scan of every ride's samples.
    curve: buildPowerCurve(watts).watts,
    summary: {
      ...summary,
      details: rideDetails(ride.streams, settings),
      // The device's own figure when the file carried one. It models metabolic
      // cost from heart rate; everything derivable here is mechanical work.
      reportedCalories: ride.reported.calories ?? null,
    },
  });
}

/**
 * Re-derive stored rides from their saved streams.
 *
 * Summaries are denormalised at import so the library and trend never touch
 * sample data — which means they go stale whenever the power model or the
 * rider's settings change. `all` re-derives everything; otherwise only rides
 * whose figures came from another model or other settings.
 */
export async function recomputeAll(
  settings: RiderSettings,
  onProgress?: (done: number, total: number) => void,
  { all = true } = {},
): Promise<{ updated: number; failed: number }> {
  const key = analysisKey(settings);
  const rides = (await listRides()).filter((r) => all || r.analysisKey !== key);
  let updated = 0;
  let failed = 0;

  for (let i = 0; i < rides.length; i++) {
    const row = rides[i];
    onProgress?.(i + 1, rides.length);
    try {
      const stored = await getStreams(row.id);
      if (!stored) {
        failed++;
        continue;
      }
      const { watts, summary } = analyseRide(stored.streams, stored.meta, settings);
      await updateRideAnalysis(
        row.id,
        { ...summary, details: rideDetails(stored.streams, settings) },
        buildPowerCurve(watts).watts,
      );
      updated++;
    } catch {
      failed++;
    }
    await new Promise((r) => setTimeout(r, 0));
  }

  return { updated, failed };
}

export interface ImportProgress {
  file: string;
  index: number;
  total: number;
}

export interface ImportOutcome {
  added: number;
  replaced: number;
  /** Activities that parsed fine but are not rides. */
  skipped: { file: string; sport: string }[];
  failed: { file: string; reason: string }[];
}

/** Below this a file has no ride in it, whatever its headers claim. */
export const MIN_ANALYSABLE_METRES = 300;

/** Thrown when a ride carries no usable distance — e.g. a strap-only recording. */
export class NoRideDataError extends Error {
  constructor(readonly rideName: string) {
    super("no distance recorded");
    this.name = "NoRideDataError";
  }
}

/** Thrown when a file parses but is not a bike ride. */
export class NotARideError extends Error {
  constructor(readonly sport: string) {
    super(`not a ride (${sport})`);
    this.name = "NotARideError";
  }
}

/**
 * Import many files, continuing past failures.
 *
 * A bulk export is thousands of files and some of them will be corrupt, or a
 * sport this app doesn't model. Aborting the whole import on the first bad file
 * would make the feature useless, so failures are collected and reported.
 */
export async function importFiles(
  files: File[],
  settings: RiderSettings,
  onProgress?: (progress: ImportProgress) => void,
): Promise<ImportOutcome> {
  const outcome: ImportOutcome = { added: 0, replaced: 0, skipped: [], failed: [] };

  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    onProgress?.({ file: file.name, index: i, total: files.length });
    try {
      const parsed = await parseFile(file);
      const result = await importRide(parsed, settings);
      if (result.replaced) outcome.replaced++;
      else outcome.added++;
    } catch (e) {
      if (e instanceof NotARideError) {
        outcome.skipped.push({ file: file.name, sport: e.sport });
      } else if (e instanceof NoRideDataError) {
        outcome.skipped.push({ file: file.name, sport: "no distance" });
      } else {
        outcome.failed.push({
          file: file.name,
          reason: e instanceof Error ? e.message : "could not be read",
        });
      }
    }
    // Yield to the event loop so the progress UI can actually paint.
    await new Promise((r) => setTimeout(r, 0));
  }

  return outcome;
}

/**
 * Strava exports every activity gzipped, so .gz support is not optional —
 * without it most of a real export is unreadable. DecompressionStream is a web
 * standard, so this costs no dependency.
 */
async function gunzip(buffer: ArrayBuffer): Promise<ArrayBuffer> {
  const stream = new Blob([buffer]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

export async function parseFile(file: File): Promise<ParsedRide> {
  let name = file.name.toLowerCase();
  let buffer = await file.arrayBuffer();

  if (name.endsWith(".gz")) {
    buffer = await gunzip(buffer);
    name = name.slice(0, -3);
  }

  if (name.endsWith(".fit")) {
    const { parseFit } = await import("@/lib/ingest/fit");
    return parseFit(buffer);
  }
  const text = new TextDecoder().decode(buffer);
  if (name.endsWith(".gpx")) {
    const { parseGpx } = await import("@/lib/ingest/gpx");
    return parseGpx(text);
  }
  if (name.endsWith(".tcx")) {
    const { parseTcx } = await import("@/lib/ingest/tcx");
    return parseTcx(text);
  }
  throw new Error("not a .fit, .gpx or .tcx file");
}
