import { and, eq, gte, lte, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { AnalysisSummary } from "@/lib/analysis/analyse";
import type { RideStreams } from "@/lib/analysis/types";
import { DEFAULT_SETTINGS, sanitise, type RiderSettings } from "@/lib/rider-settings";
import { isSameRide, MATCH_TOLERANCE_SECONDS, type RideTiming } from "./match";

/**
 * Writing rides on the server, shared by the upload endpoint and Strava sync.
 *
 * Both paths have to agree on one rule — a file ride is never displaced by a
 * Strava copy, and a Strava copy is always displaced by the file — so the
 * writes and the matching live in one place rather than two.
 */

export type RideRow = typeof schema.rides.$inferInsert;

/**
 * Store a ride and its samples, both or neither: a ride without samples would
 * never be sent again, because the server already lists it.
 */
export async function writeRide(row: RideRow, streams: RideStreams): Promise<void> {
  const { rides, rideStreams } = schema;
  // Left out of the update when absent, so re-uploading a file over a ride
  // that Strava already linked keeps the link instead of nulling it. The name
  // goes with the link: Strava's is the one the rider sees everywhere else.
  const { stravaActivityId, ...rest } = row;
  const set =
    stravaActivityId == null
      ? {
          ...rest,
          name: sql`case when ${rides.stravaActivityId} is null then excluded.name else ${rides.name} end`,
        }
      : row;

  // A file can have been uploaded while Strava's samples were being fetched. The
  // file wins, so a Strava copy only ever writes over another Strava copy.
  const isStrava = row.source === "strava";
  const stillStrava = sql`exists (select 1 from ${rides} where ${rides.userId} = ${row.userId} and ${rides.id} = ${row.id} and ${rides.source} = 'strava')`;

  const buffers = {
    rideId: row.id,
    userId: row.userId,
    sampleCount: row.sampleCount,
    time: toBuffer(streams.time)!,
    distance: toBuffer(streams.distance)!,
    altitude: toBuffer(streams.altitude)!,
    latlng: toBuffer(streams.latlng),
    speed: toBuffer(streams.speed),
    heartrate: toBuffer(streams.heartrate),
    cadence: toBuffer(streams.cadence),
    power: toBuffer(streams.power),
    temperature: toBuffer(streams.temperature),
    paused: toBuffer(streams.paused),
  };

  await db.batch([
    // Conflict target is the composite key: a ride id is only unique within an
    // account, so targeting id alone would let one rider's upload overwrite
    // another's ride when they rode together.
    db
      .insert(rides)
      .values(row)
      .onConflictDoUpdate({
        target: [rides.userId, rides.id],
        set,
        setWhere: isStrava ? eq(rides.source, "strava") : undefined,
      }),
    db
      .insert(rideStreams)
      .values(buffers)
      .onConflictDoUpdate({
        target: [rideStreams.userId, rideStreams.rideId],
        set: buffers,
        setWhere: isStrava ? stillStrava : undefined,
      }),
  ]);
}

export interface NearbyRide {
  id: string;
  name: string;
  source: string;
  stravaActivityId: number | null;
}

/** Stored rides that are the same ride as `timing`, by tolerance rather than id. */
export async function findSameRides(userId: string, timing: RideTiming): Promise<NearbyRide[]> {
  const start = new Date(timing.startedAt).getTime();
  const window = MATCH_TOLERANCE_SECONDS * 1000;
  const rows = await db
    .select({
      id: schema.rides.id,
      name: schema.rides.name,
      source: schema.rides.source,
      stravaActivityId: schema.rides.stravaActivityId,
      startedAt: schema.rides.startedAt,
      durationSeconds: schema.rides.durationSeconds,
    })
    .from(schema.rides)
    .where(
      and(
        eq(schema.rides.userId, userId),
        gte(schema.rides.startedAt, new Date(start - window)),
        lte(schema.rides.startedAt, new Date(start + window)),
      ),
    );
  return rows
    .filter((r) => isSameRide(r, timing))
    .map(({ id, name, source, stravaActivityId }) => ({ id, name, source, stravaActivityId }));
}

/**
 * A file ride has just been stored: remove any Strava copy of the same ride.
 *
 * The copy's activity id moves onto the file ride, so "View on Strava" and
 * later renames still find it. Deleted before the id is moved, because the
 * activity id is unique per rider and two rows cannot hold it at once.
 */
export async function supersedeStravaCopies(
  userId: string,
  kept: RideTiming & { id: string },
): Promise<void> {
  const copies = (await findSameRides(userId, kept)).filter(
    (r) => r.id !== kept.id && r.source === "strava",
  );
  if (copies.length === 0) return;

  for (const copy of copies) {
    await db
      .delete(schema.rides)
      .where(
        and(
          eq(schema.rides.userId, userId),
          eq(schema.rides.id, copy.id),
          eq(schema.rides.source, "strava"),
        ),
      );
  }

  const linked = copies.find((c) => c.stravaActivityId != null);
  if (!linked) return;
  await db
    .update(schema.rides)
    .set({ stravaActivityId: linked.stravaActivityId, name: linked.name, updatedAt: new Date() })
    .where(and(eq(schema.rides.userId, userId), eq(schema.rides.id, kept.id)));
}

/** The rider's saved numbers, or null when they have saved none. */
export async function savedRiderSettings(userId: string): Promise<RiderSettings | null> {
  const [saved] = await db
    .select()
    .from(schema.riderSettings)
    .where(eq(schema.riderSettings.userId, userId))
    .limit(1);
  // Through the clamp on the way out too: a row from before a bound changed
  // would otherwise reach a client as a value it will not accept back.
  return saved ? sanitise(saved) : null;
}

export async function loadRiderSettings(userId: string): Promise<RiderSettings> {
  return (await savedRiderSettings(userId)) ?? DEFAULT_SETTINGS;
}

/** An analysis as columns. The durations are integers in the table. */
export function analysisColumns(summary: AnalysisSummary) {
  return {
    ...summary,
    durationSeconds: Math.round(summary.durationSeconds),
    movingSeconds: Math.round(summary.movingSeconds),
  };
}

function toBuffer(view: ArrayBufferView | undefined): Uint8Array | null {
  if (!view) return null;
  return new Uint8Array(view.buffer as ArrayBuffer, view.byteOffset, view.byteLength);
}
