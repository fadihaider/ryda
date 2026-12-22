import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { requireUser } from "@/lib/auth";
import { recomputeRides } from "@/lib/analysis/recompute";

export const maxDuration = 60;

/**
 * Re-derive every stored summary from the samples, with the rider's current
 * numbers and the current model.
 *
 * Runs automatically for stale rides when settings change and in the daily job.
 * Exposed on its own as the way to insist.
 */
export async function POST(request: Request) {
  const user = await requireUser(request);
  if (!user) return Response.json({ error: "sign in first" }, { status: 401 });

  // Marked stale first, so what this request has no time for is still done later.
  await db
    .update(schema.rides)
    .set({ analysisKey: null })
    .where(eq(schema.rides.userId, user.id));
  return Response.json(await recomputeRides(user.id, Date.now() + 45_000));
}
