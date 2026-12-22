import type { RideSummary } from "@/lib/store/rides";
import type { WireRide } from "./wire";

/**
 * Does this browser know something about a stored ride that the server does not?
 *
 * Only what the server cannot work out for itself counts: a rename, and the
 * calorie figure a re-import newly found in the file. Power, load and the rest
 * are derived on each side from the same samples, so a difference there means
 * one side is due to re-derive and is never a reason to send anything.
 */
export function differs(
  local: Pick<RideSummary, "name" | "reportedCalories">,
  remote: Pick<WireRide, "name" | "reportedCalories">,
): boolean {
  const [a, b] = [local.reportedCalories ?? null, remote.reportedCalories ?? null];
  // The server stores a 32-bit float, so allow for the rounding.
  const sameCalories = a === null || b === null ? a === b : Math.abs(a - b) < 0.1;
  return local.name !== remote.name || !sameCalories;
}
