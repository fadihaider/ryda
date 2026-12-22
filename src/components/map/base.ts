import { Map as MlMap, NavigationControl, setWorkerUrl, type LngLatBoundsLike } from "maplibre-gl";
import type { Theme } from "@/lib/theme";
import { mapStyle } from "./style";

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

/**
 * Every map in the app: same basemap, zoom buttons top left, no rotation, and
 * the page's own scroll left alone until the rider clicks into the map.
 *
 * Null when the browser cannot do WebGL2, so callers can say so. Draw on
 * `style.load`, which comes before any basemap tile does.
 */
export function createMap(
  container: HTMLElement,
  theme: Theme,
  bounds: LngLatBoundsLike | undefined,
  padding = 16,
): MlMap | null {
  let map: MlMap;
  try {
    map = new MlMap({
      container,
      style: mapStyle(theme),
      bounds,
      fitBoundsOptions: { padding },
      // The tile source carries the attribution it requires.
      attributionControl: { compact: true },
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      maxZoom: 18,
      fadeDuration: 0,
    });
  } catch (e) {
    console.warn("map unavailable:", e);
    return null;
  }
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  map.addControl(new NavigationControl({ showCompass: false }), "top-left");
  map.scrollZoom.disable();
  map.on("click", () => map.scrollZoom.enable());

  // Exposed so scripts/capture.mjs can wait for tiles instead of guessing at a
  // sleep duration. Development only — never shipped to production.
  if (process.env.NODE_ENV !== "production") {
    (window as unknown as { __rydaMap?: MlMap }).__rydaMap = map;
  }
  return map;
}

export const MAP_UNAVAILABLE = "Map unavailable: this browser has WebGL turned off";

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
