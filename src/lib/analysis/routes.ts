import { metresBetween, type LatLng } from "./track";

/**
 * Rides that followed the same course.
 *
 * Each track is resampled to the same number of evenly spaced points and
 * compared point by point, in order, so direction counts: the same loop ridden
 * the other way round is a different route, with its climbs the other way up.
 */

const POINTS = 80;

export interface RouteCandidate {
  id: string;
  distance: number;
  points: LatLng[];
}

function resample(points: LatLng[]): LatLng[] | null {
  const along = [0];
  for (let i = 1; i < points.length; i++) {
    along.push(along[i - 1] + metresBetween(points[i - 1], points[i]));
  }
  const total = along[along.length - 1];
  if (!(total > 0)) return null;
  const out: LatLng[] = [];
  let j = 0;
  for (let k = 0; k < POINTS; k++) {
    const target = (total * k) / (POINTS - 1);
    while (j < along.length - 2 && along[j + 1] < target) j++;
    const step = along[j + 1] - along[j];
    const f = step > 0 ? Math.min(1, (target - along[j]) / step) : 0;
    const [a, b] = [points[j], points[j + 1]];
    out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]);
  }
  return out;
}

interface Prepared {
  id: string;
  distance: number;
  points: LatLng[];
}

function sameRoute(a: Prepared, b: Prepared): boolean {
  if (Math.abs(a.distance - b.distance) / Math.max(a.distance, b.distance) > 0.12) return false;
  if (metresBetween(a.points[0], b.points[0]) > 600) return false;
  if (metresBetween(a.points[POINTS - 1], b.points[POINTS - 1]) > 600) return false;
  const apart = a.points.map((p, i) => metresBetween(p, b.points[i])).sort((x, y) => x - y);
  return apart[Math.round(0.5 * (POINTS - 1))] < 150 && apart[Math.round(0.9 * (POINTS - 1))] < 400;
}

/** Groups of two or more ride ids, largest first. */
export function clusterRoutes(candidates: RouteCandidate[]): string[][] {
  const rides = candidates
    .filter((c) => c.points.length >= 2 && c.distance > 1000)
    .map((c) => ({ ...c, points: resample(c.points) }))
    .filter((c): c is Prepared => c.points !== null)
    .sort((a, b) => a.distance - b.distance);
  const parent = rides.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < rides.length; i++) {
    for (let j = i + 1; j < rides.length; j++) {
      if (rides[j].distance > rides[i].distance * 1.14) break;
      if (find(i) !== find(j) && sameRoute(rides[i], rides[j])) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, string[]>();
  rides.forEach((r, i) => groups.set(find(i), [...(groups.get(find(i)) ?? []), r.id]));
  return [...groups.values()].filter((g) => g.length > 1).sort((a, b) => b.length - a.length);
}
