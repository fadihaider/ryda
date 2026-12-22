"use client";

import Link from "next/link";
import { useDeferredValue, useMemo } from "react";
import { findRoutes } from "@/components/routes/groups";
import { useLibrary } from "@/lib/store/library";

/** A link to the ride's route, when it has been ridden more than once. */
export function SameRoute({ rideId }: { rideId?: string }) {
  // Grouping reads every ride's track, so it waits until the page has painted.
  const rides = useDeferredValue(useLibrary().rides);
  const route = useMemo(
    () =>
      rideId && rides
        ? findRoutes(rides).find((r) => r.rides.some((x) => x.id === rideId))
        : undefined,
    [rides, rideId],
  );
  if (!route) return null;
  return (
    <Link className="btn" href={`/routes/${route.id}`}>
      Same route ×{route.rides.length} →
    </Link>
  );
}
