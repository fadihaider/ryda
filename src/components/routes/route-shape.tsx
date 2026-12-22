import { useMemo } from "react";
import { decodePolyline } from "@/lib/analysis/track";

const SIZE = 44;
const MARGIN = 4;

/** A route's outline, drawn flat from its points, with no map behind it. */
export function RouteShape({ track }: { track: string }) {
  const path = useMemo(() => {
    const points = decodePolyline(track);
    const lats = points.map((p) => p[0]);
    const lngs = points.map((p) => p[1]);
    const [south, north] = [Math.min(...lats), Math.max(...lats)];
    const [west, east] = [Math.min(...lngs), Math.max(...lngs)];
    // A degree of longitude is shorter away from the equator.
    const stretch = Math.cos(((south + north) / 2) * (Math.PI / 180));
    const width = (east - west) * stretch;
    const height = north - south;
    const scale = (SIZE - 2 * MARGIN) / (Math.max(width, height) || 1);
    const left = (SIZE - width * scale) / 2;
    const top = (SIZE - height * scale) / 2;
    return points
      .map(
        ([lat, lng], i) =>
          `${i ? "L" : "M"}${(left + (lng - west) * stretch * scale).toFixed(1)},${(top + (north - lat) * scale).toFixed(1)}`,
      )
      .join("");
  }, [track]);

  return (
    <svg aria-hidden width={SIZE} height={SIZE} className="block">
      <path
        d={path}
        fill="none"
        stroke="var(--ink-secondary)"
        strokeWidth={1.5}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}
