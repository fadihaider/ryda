import { and, eq, isNull, ne, or } from "drizzle-orm";
import { db, schema } from "@/db";
import { analyseRide, analysisKey } from "@/lib/analysis/analyse";
import type { AltitudeSource } from "@/lib/analysis/types";
import type { RiderSettings } from "@/lib/rider-settings";
import { analysisColumns, loadRiderSettings } from "@/lib/rides/server-store";
import { decodeStoredStreams } from "@/lib/sync/wire";

/**
 * Re-derive every stored summary from the samples.
 *
 * A ride row carries two kinds of number. The samples are a record of what
 * happened and never change. Mean power, weighted power and load are an
 * *interpretation* of them, and they change whenever the rider's mass or
 * threshold changes, or whenever the model itself improves.
 *
 * Those interpreted numbers were written once, by whichever client uploaded the
 * ride, and then never touched — while the ride screen recomputed them live on
 * every open. So the list and the detail drifted apart and showed different
 * figures for the same ride: 106 W against 137 W, load 80 against 318. Both were
 * honestly computed; they were answers from different days.
 *
 * Every row records the model and settings it was derived with, so only rows
 * where those have changed are touched, and a run cut short is finished by the
 * next one. It is deliberately a write-time job: recomputing on read would mean
 * decoding a megabyte of samples per ride every time a list is drawn.
 */
export interface RecomputeResult {
  recomputed: number;
  failed: number;
}

/** Re-derive the rider's stale rides, stopping at `deadline` (epoch ms). */
export async function recomputeRides(userId: string, deadline: number): Promise<RecomputeResult> {
  const total: RecomputeResult = { recomputed: 0, failed: 0 };
  // Again until a pass finds nothing: a settings change landing halfway through
  // starts a run of its own, and whichever finishes last has to be right.
  for (;;) {
    const pass = await recomputePass(userId, await loadRiderSettings(userId), deadline);
    total.recomputed += pass.recomputed;
    total.failed = pass.failed;
    if (pass.recomputed === 0 || Date.now() >= deadline) return total;
  }
}

async function recomputePass(
  userId: string,
  settings: RiderSettings,
  deadline: number,
): Promise<RecomputeResult> {
  const { rides, rideStreams } = schema;
  const stale = or(isNull(rides.analysisKey), ne(rides.analysisKey, analysisKey(settings)));
  const due = await db
    .select({
      id: rides.id,
      altitudeSource: rides.altitudeSource,
      speedIsDerived: rides.speedIsDerived,
    })
    .from(rides)
    .where(and(eq(rides.userId, userId), stale));

  let recomputed = 0;
  let failed = 0;
  for (const ride of due) {
    if (Date.now() >= deadline) break;
    try {
      const [row] = await db
        .select()
        .from(rideStreams)
        .where(and(eq(rideStreams.rideId, ride.id), eq(rideStreams.userId, userId)))
        .limit(1);
      if (!row) {
        failed++;
        continue;
      }
      const { streams, meta } = decodeStoredStreams(
        row,
        ride.altitudeSource as AltitudeSource,
        ride.speedIsDerived,
      );
      // reportedCalories is not among these: it comes from the original file,
      // so there is nothing here to re-derive it from.
      await db
        .update(rides)
        .set({
          ...analysisColumns(analyseRide(streams, meta, settings).summary),
          updatedAt: new Date(),
        })
        .where(and(eq(rides.id, ride.id), eq(rides.userId, userId)));
      recomputed++;
    } catch {
      failed++;
    }
  }
  return { recomputed, failed };
}
