"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getStreams, listRides, type RideSummary } from "@/lib/store/rides";
import type { RideMeta, RideStreams } from "@/lib/analysis/types";
import { Empty } from "@/components/ui";
import { RideView } from "./ride-view";

interface Loaded {
  streams: RideStreams;
  meta: RideMeta;
  name: string;
  startedAt: string;
  reportedCalories: number | null;
  stravaActivityId: number | null;
  stravaAverageWatts: number | null;
}

/**
 * Opens the ride named by ?id=.
 *
 * There is deliberately no fallback ride. This screen used to generate a
 * plausible-looking synthetic ride when opened without an id, which was useful
 * while there was nothing else to look at and actively misleading afterwards:
 * every number on it was invented, and nothing on the page said so.
 */
export function RideLoader() {
  const params = useSearchParams();
  const id = params.get("id");
  const [ride, setRide] = useState<Loaded | null | "missing">(null);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    (async () => {
      const [streams, rides] = await Promise.all([getStreams(id), listRides()]);
      if (cancelled) return;
      const summary: RideSummary | undefined = rides.find((r) => r.id === id);
      if (!streams || !summary) {
        setRide("missing");
        return;
      }
      setRide({
        streams: streams.streams,
        meta: streams.meta,
        name: summary.name,
        startedAt: summary.startedAt,
        reportedCalories: summary.reportedCalories,
        stravaActivityId: summary.stravaActivityId ?? null,
        stravaAverageWatts: summary.stravaAverageWatts ?? null,
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (!id) return <NoRide>Pick a ride to open it here.</NoRide>;
  if (ride === null) return <Empty>Loading ride…</Empty>;
  if (ride === "missing") {
    return <NoRide>That ride isn&apos;t in this browser.</NoRide>;
  }

  return (
    <RideView
      // A selection and a map belong to one ride.
      key={id}
      rideId={id}
      streams={ride.streams}
      meta={ride.meta}
      name={ride.name}
      startedAt={ride.startedAt}
      reportedCalories={ride.reportedCalories}
      stravaActivityId={ride.stravaActivityId}
      stravaAverageWatts={ride.stravaAverageWatts}
    />
  );
}

/** In place of the ride, with the way back to one. */
function NoRide({ children }: { children: React.ReactNode }) {
  return (
    <Empty>
      {children}{" "}
      <Link href="/library" className="link">
        All rides
      </Link>
    </Empty>
  );
}
