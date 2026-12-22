import { setWorkerUrl, type LngLatBoundsLike } from "maplibre-gl";

/**
 * OpenFreeMap: no API key, no account, no request cap, commercial use allowed.
 * Kept in an env var because the public instance is donation-funded — if it
 * ever goes away, their weekly planet dumps can be self-hosted at the same
 * style paths without touching this file.
 */
const TILE_BASE =
  process.env.NEXT_PUBLIC_MAP_STYLE_BASE ?? "https://tiles.openfreemap.org/styles";

/**
 * Point MapLibre at a worker we serve ourselves.
 *
 * Its default is `new URL('./maplibre-gl-worker.mjs', import.meta.url)`, which
 * after bundling resolves inside /_next/static/chunks/ — a 404 that Next answers
 * with HTML, so the module worker is rejected for its MIME type and the map
 * never fires `load`. scripts/sync-maplibre-worker.mjs puts the file here.
 *
 * Module scope, so it runs exactly once before any Map is constructed.
 */
setWorkerUrl("/maplibre/maplibre-gl-worker.mjs");

export function isDark(): boolean {
  if (typeof document === "undefined") return true;
  const attr = document.documentElement.getAttribute("data-theme");
  if (attr === "dark") return true;
  if (attr === "light") return false;
  return !window.matchMedia("(prefers-color-scheme: light)").matches;
}

/** The basemap for the current theme. */
export function mapStyle(): string {
  return `${TILE_BASE}/${isDark() ? "dark" : "positron"}`;
}

export function boundsOf(coords: [number, number][]): LngLatBoundsLike {
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    if (lng < minLng) minLng = lng;
    if (lat < minLat) minLat = lat;
    if (lng > maxLng) maxLng = lng;
    if (lat > maxLat) maxLat = lat;
  }
  return [
    [minLng, minLat],
    [maxLng, maxLat],
  ];
}
