import { requireUser } from "@/lib/auth";
import { recomputeRides } from "@/lib/analysis/recompute";
import { loadRiderSettings } from "@/lib/rides/server-store";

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

  const result = await recomputeRides(user.id, await loadRiderSettings(user.id), { all: true });
  return Response.json(result);
}
