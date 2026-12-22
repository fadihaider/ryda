import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";

export interface SegmentEffort {
  id: string;
  /** The ride it was part of, or null when that ride is no longer stored. */
  rideId: string | null;
  rideName: string | null;
  startedAtLocal: string;
  elapsedSeconds: number;
  movingSeconds: number;
  meanHeartRate: number | null;
  maxHeartRate: number | null;
}

export interface SegmentResponse {
  id: string;
  name: string;
  city: string | null;
  distanceMeters: number;
  meanGrade: number;
  climbCategory: number;
  /** Oldest first. */
  efforts: SegmentEffort[];
}

/** One segment, with every effort the rider has made on it. */
export async function GET(request: Request, { params }: RouteContext<"/api/segments/[id]">) {
  const user = await requireUser(request);
  if (!user) return Response.json({ error: "sign in first" }, { status: 401 });

  const { id } = await params;
  const { segmentEfforts: e, rides } = schema;
  const rows = await db
    .select({ effort: e, rideId: rides.id, rideName: rides.name })
    .from(e)
    .leftJoin(rides, and(eq(rides.userId, e.userId), eq(rides.stravaActivityId, e.activityId)))
    .where(and(eq(e.userId, user.id), eq(e.segmentId, id)))
    .orderBy(asc(e.startedAtLocal));
  if (rows.length === 0) return Response.json({ error: "no such segment" }, { status: 404 });

  const { name, city, distanceMeters, meanGrade, climbCategory } = rows[rows.length - 1].effort;
  const body: SegmentResponse = {
    id,
    name,
    city,
    distanceMeters,
    meanGrade,
    climbCategory,
    efforts: rows.map(({ effort, rideId, rideName }) => ({
      id: effort.id,
      rideId,
      rideName,
      startedAtLocal: effort.startedAtLocal,
      elapsedSeconds: effort.elapsedSeconds,
      movingSeconds: effort.movingSeconds,
      meanHeartRate: effort.meanHeartRate,
      maxHeartRate: effort.maxHeartRate,
    })),
  };
  return Response.json(body);
}
