import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";

export interface SegmentSummary {
  id: string;
  name: string;
  city: string | null;
  distanceMeters: number;
  /** Percent. */
  meanGrade: number;
  /** Strava's scale: 0 is uncategorised, 5 is hors catégorie. */
  climbCategory: number;
  efforts: number;
  bestSeconds: number;
  /** The rider's own wall-clock time, as are the others here. */
  bestAt: string;
  lastSeconds: number;
  lastAt: string;
}

export interface SegmentsResponse {
  segments: SegmentSummary[];
  /** False when there is no Strava connection to read segments from. */
  connected: boolean;
}

/** Every Strava segment the rider has ridden, most ridden first. */
export async function GET(request: Request) {
  const user = await requireUser(request);
  if (!user) return Response.json({ error: "sign in first" }, { status: 401 });

  const { segmentEfforts: e, stravaConnections } = schema;
  const [efforts, connection] = await Promise.all([
    db
      .select({
        id: e.segmentId,
        name: e.name,
        city: e.city,
        distanceMeters: e.distanceMeters,
        meanGrade: e.meanGrade,
        climbCategory: e.climbCategory,
        seconds: e.elapsedSeconds,
        at: e.startedAtLocal,
      })
      .from(e)
      .where(eq(e.userId, user.id))
      .orderBy(asc(e.startedAtLocal)),
    db
      .select({ userId: stravaConnections.userId })
      .from(stravaConnections)
      .where(eq(stravaConnections.userId, user.id)),
  ]);

  const segments = new Map<string, SegmentSummary>();
  for (const { seconds, at, ...segment } of efforts) {
    const seen = segments.get(segment.id);
    const best = seen && seen.bestSeconds <= seconds ? seen : null;
    // Oldest first, so the last one written is the latest, name included.
    segments.set(segment.id, {
      ...segment,
      efforts: (seen?.efforts ?? 0) + 1,
      bestSeconds: best?.bestSeconds ?? seconds,
      bestAt: best?.bestAt ?? at,
      lastSeconds: seconds,
      lastAt: at,
    });
  }

  const body: SegmentsResponse = {
    segments: [...segments.values()].sort((a, b) => b.efforts - a.efforts),
    connected: connection.length > 0,
  };
  return Response.json(body);
}
