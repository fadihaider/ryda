import { db, schema } from "@/db";
import { recomputeRides, type RecomputeResult } from "@/lib/analysis/recompute";
import { loadRiderSettings } from "@/lib/rides/server-store";
import { runDaily } from "@/lib/strava/sync";

export const maxDuration = 300;

/**
 * The daily safety net: picks up anything the webhook missed and continues the
 * history backfill, then re-derives what is out of date. Vercel sends CRON_SECRET as a bearer token.
 */
export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return new Response("Unauthorized", { status: 401 });
  }
  const deadline = Date.now() + 280_000;
  const results = await runDaily(200_000);

  // The other daily job: rides whose figures an earlier model produced.
  const recomputed: Record<string, RecomputeResult> = {};
  const riders = await db.selectDistinct({ userId: schema.rides.userId }).from(schema.rides);
  for (const { userId } of riders) {
    recomputed[userId] = await recomputeRides(userId, await loadRiderSettings(userId), {
      deadline,
    });
  }
  return Response.json({ results, recomputed });
}
