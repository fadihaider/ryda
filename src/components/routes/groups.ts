import { clusterRoutes } from "@/lib/analysis/routes";
import { decodePolyline } from "@/lib/analysis/track";
import type { RideSummary } from "@/lib/store/rides";

/** Rides on the same course. There is no stored route: it is found each time. */
export interface Route {
  /** The earliest ride's id, so it holds still as later rides are added. */
  id: string;
  /** The name most of its rides have. */
  name: string;
  /** Oldest first. */
  rides: RideSummary[];
}

export function findRoutes(rides: RideSummary[]): Route[] {
  const byId = new Map(rides.map((r) => [r.id, r]));
  const candidates = rides.flatMap((r) =>
    r.details?.track
      ? [{ id: r.id, distance: r.distanceMeters, points: decodePolyline(r.details.track) }]
      : [],
  );
  return clusterRoutes(candidates).map((ids) => {
    const group = ids
      .map((id) => byId.get(id)!)
      .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const names = new Map<string, number>();
    for (const r of group) names.set(r.name, (names.get(r.name) ?? 0) + 1);
    const [name] = [...names].sort((a, b) => b[1] - a[1])[0];
    return { id: group[0].id, name, rides: group };
  });
}

export const fastest = (route: Route): RideSummary =>
  route.rides.reduce((best, r) => (r.movingSeconds < best.movingSeconds ? r : best));

/** The mean of a figure over the route's rides. */
export function average(route: Route, key: "distanceMeters" | "elevationGainMeters"): number {
  return route.rides.reduce((sum, r) => sum + r[key], 0) / route.rides.length;
}
