import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import { computeTrainingLoad } from "@/lib/analysis/training-load";
import { isCalendarDay } from "@/lib/analysis/calendar";
import { filterHeartRate } from "@/lib/analysis/heart";
import { HEART_RATE_ZONES, movingOnly, zoneBreakdown } from "@/lib/analysis/zones";
import { savedRiderSettings } from "@/lib/rides/server-store";
import { decodeStoredStreams, encodeChannel, type ChannelName } from "@/lib/sync/wire";
import {
  edmontonToday,
  toWallEffort,
  toWallRide,
  wallKeyAccepted,
} from "@/lib/wall-export";

/**
 * The rider's rides, for the wall display on another machine.
 *
 * Read-only and key-gated: `Authorization: Bearer <WALL_EXPORT_KEY>`, and
 * nothing else — no session, no cookie — so the key opens this route and no
 * other. The shaping lives in `lib/wall-export`; this file fetches and answers.
 *
 *   GET /api/export/wall?today=2026-12-22     the index, no samples
 *   GET /api/export/wall?ride=<id>            one ride's samples and zones
 *
 * The index is polled every thirty minutes, so it never decodes a ride's
 * samples. Heart-rate zones need them and ryda stores no per-ride zone figure,
 * so zones travel with the ride answer instead, which the wall fetches once per
 * changed ride.
 */

/** The channels the wall draws, in the existing wire encoding. */
const WALL_CHANNELS = ["time", "distance", "altitude", "latlng", "speed", "heartrate", "paused"] as const;

const noStore = { "Cache-Control": "private, no-store" };
const answer = (body: unknown, status = 200) =>
  Response.json(body, { status, headers: noStore });

export async function GET(request: Request) {
  if (!wallKeyAccepted(request.headers.get("authorization"), process.env.WALL_EXPORT_KEY)) {
    return answer({ error: "unauthorized" }, 401);
  }

  // One rider. With two, picking one would be a guess about whose rides these
  // are, so the route refuses instead.
  const riders = await db
    .selectDistinct({ userId: schema.rides.userId })
    .from(schema.rides)
    .limit(2);
  if (riders.length > 1) return answer({ error: "more than one rider has rides" }, 409);
  const userId = riders[0]?.userId;

  const query = new URL(request.url).searchParams;
  const rideId = query.get("ride");
  if (rideId !== null) {
    if (!rideId) return answer({ error: "ride must not be empty" }, 400);
    return userId ? rideAnswer(userId, rideId) : answer({ error: "not found" }, 404);
  }

  const supplied = query.get("today");
  // A day past tomorrow would build a daily series out to that date, so a far
  // future `today` falls back to the real one.
  const real = edmontonToday();
  const limit = new Date(Date.parse(real) + 86_400_000).toISOString().slice(0, 10);
  const today = isCalendarDay(supplied) && supplied <= limit ? supplied : real;
  return answer(await indexAnswer(userId, today));
}

async function indexAnswer(userId: string | undefined, today: string) {
  if (!userId) return { today, lastSyncAt: null, rides: [], efforts: [], fitness: [] };

  const { rides, rideStreams, stravaActivities, segmentEfforts, stravaConnections } = schema;

  const [rows, efforts, [connection]] = await Promise.all([
    db
      .select({
        id: rides.id,
        name: rides.name,
        startedAt: rides.startedAt,
        localDate: rides.localDate,
        durationSeconds: rides.durationSeconds,
        movingSeconds: rides.movingSeconds,
        distanceMeters: rides.distanceMeters,
        elevationGainMeters: rides.elevationGainMeters,
        meanHeartRate: rides.meanHeartRate,
        load: rides.load,
        loadSource: rides.loadSource,
        updatedAt: rides.updatedAt,
        analysisKey: rides.analysisKey,
        sampleCount: rides.sampleCount,
        // Presence only: the stream bytes themselves stay in the database.
        hasStreams: sql<boolean>`${rideStreams.rideId} is not null`,
        hasGps: sql<boolean>`${rideStreams.latlng} is not null`,
        effortsSyncedAt: stravaActivities.effortsSyncedAt,
      })
      .from(rides)
      .leftJoin(
        rideStreams,
        and(eq(rideStreams.userId, rides.userId), eq(rideStreams.rideId, rides.id)),
      )
      .leftJoin(
        stravaActivities,
        and(
          eq(stravaActivities.userId, rides.userId),
          eq(stravaActivities.activityId, rides.stravaActivityId),
        ),
      )
      .where(eq(rides.userId, userId))
      .orderBy(desc(rides.startedAt)),
    // Efforts hang off the Strava activity, so a ride's id is found through it.
    db
      .select({
        rideId: rides.id,
        segmentId: segmentEfforts.segmentId,
        name: segmentEfforts.name,
        city: segmentEfforts.city,
        distanceMeters: segmentEfforts.distanceMeters,
        meanGrade: segmentEfforts.meanGrade,
        elapsedSeconds: segmentEfforts.elapsedSeconds,
        startedAtLocal: segmentEfforts.startedAtLocal,
      })
      .from(segmentEfforts)
      .innerJoin(
        rides,
        and(
          eq(rides.userId, segmentEfforts.userId),
          eq(rides.stravaActivityId, segmentEfforts.activityId),
        ),
      )
      .where(eq(segmentEfforts.userId, userId))
      .orderBy(asc(segmentEfforts.startedAtLocal), asc(segmentEfforts.id)),
    db
      .select({ lastRunAt: stravaConnections.lastRunAt })
      .from(stravaConnections)
      .where(eq(stravaConnections.userId, userId))
      .limit(1),
  ]);

  // The same call /api/trend makes, unrounded, so the wall's numbers are the
  // Trend page's numbers.
  const fitness = computeTrainingLoad(
    rows.map((r) => ({ date: r.localDate, load: r.load })),
    { to: today },
  );

  return {
    today,
    lastSyncAt: connection?.lastRunAt?.toISOString() ?? null,
    rides: rows.map(toWallRide),
    efforts: efforts.map(toWallEffort),
    fitness,
  };
}

/** One ride's samples, and its time in each heart-rate zone. */
async function rideAnswer(userId: string, id: string) {
  const { rideStreams, rides } = schema;

  const [[row], [ride]] = await Promise.all([
    db
      .select({
        sampleCount: rideStreams.sampleCount,
        time: rideStreams.time,
        distance: rideStreams.distance,
        altitude: rideStreams.altitude,
        latlng: rideStreams.latlng,
        speed: rideStreams.speed,
        heartrate: rideStreams.heartrate,
        paused: rideStreams.paused,
      })
      .from(rideStreams)
      .where(and(eq(rideStreams.userId, userId), eq(rideStreams.rideId, id)))
      .limit(1),
    db
      .select({ altitudeSource: rides.altitudeSource, speedIsDerived: rides.speedIsDerived })
      .from(rides)
      .where(and(eq(rides.userId, userId), eq(rides.id, id)))
      .limit(1),
  ]);
  if (!row || !ride) return answer({ error: "not found" }, 404);

  const { streams, meta } = decodeStoredStreams(
    row,
    ride.altitudeSource as "barometric" | "gps" | "dem",
    ride.speedIsDerived,
  );

  const channels: Partial<Record<ChannelName, string>> = {};
  for (const name of WALL_CHANNELS) {
    const view = streams[name];
    if (view) channels[name] = encodeChannel(view);
  }

  // Zones the way the ride page makes them: moving samples only, smoothed, and
  // anchored on the rider's threshold. No threshold, no zones.
  const settings = await savedRiderSettings(userId);
  const heartRateZoneSeconds =
    streams.heartrate && settings && settings.lthr > 0
      ? zoneBreakdown(
          movingOnly(
            filterHeartRate(streams.heartrate, streams.paused),
            streams.distance,
            streams.time,
            streams.paused,
          ),
          settings.lthr,
          HEART_RATE_ZONES,
          "bpm",
        ).map((z) => z.seconds)
      : null;

  return answer({ id, sampleCount: meta.n, channels, heartRateZoneSeconds });
}
