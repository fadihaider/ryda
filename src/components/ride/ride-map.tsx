"use client";

import { useEffect, useMemo, useRef, useState } from "react";
// v6 is ESM-only and ships no default export — named imports are required.
import {
  Marker,
  Popup,
  type ExpressionSpecification,
  type GeoJSONSource,
  type Map as MlMap,
} from "maplibre-gl";
import { boundsOf, createMap, MAP_UNAVAILABLE } from "@/components/map/base";
import type { CursorStore, Selection } from "@/lib/cursor-store";
import { cssVar, useTheme } from "@/lib/theme";
import "maplibre-gl/dist/maplibre-gl.css";

export interface MapChannel {
  /** Values used to colour the trace; same sample count as latlng/2. */
  values: ArrayLike<number>;
  /** CSS custom property for this channel's hue. */
  color: string;
}

export interface RideMapProps {
  latlng: Float64Array;
  /** Cumulative metres — needed to align colour stops with the line. */
  distance: Float64Array;
  /** Colour the trace by magnitude, or null for the plain accent line. */
  channel: MapChannel | null;
  /** Stretches to pick out, with what to say about each on hover. */
  highlights: { from: number; to: number; label: string }[];
  cursor: CursorStore;
  selection: Selection | null;
}

type LngLat = [number, number];

/** Overlays go under this; it is the last one added. */
const PADDING = 24;

export function RideMap({
  latlng,
  distance,
  channel,
  highlights,
  cursor,
  selection,
}: RideMapProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MlMap | null>(null);
  const [failed, setFailed] = useState(false);
  const theme = useTheme();
  const coords = useMemo(() => toCoordinates(latlng), [latlng]);

  // --- create the map, once per ride and theme -----------------------------
  // `map` is only set once its sources exist, so the effects below that draw on
  // it run again whenever it is rebuilt.
  useEffect(() => {
    const host = hostRef.current;
    if (!host || coords.length < 2) return;
    const made = createMap(host, theme, boundsOf(coords), PADDING);
    if (!made) {
      setFailed(true);
      return;
    }

    made.once("style.load", () => {
      const casing = cssVar("--page");
      const round = { "line-cap": "round", "line-join": "round" } as const;
      // line-gradient reads ["line-progress"], which only exists when the
      // source computes line metrics.
      made.addSource("route", { type: "geojson", lineMetrics: true, data: line(coords) });
      made.addSource("highlights", { type: "geojson", data: collection([]) });
      made.addSource("selection", { type: "geojson", data: collection([]) });
      made.addSource("ends", {
        type: "geojson",
        data: collection([
          point(coords[0], { color: cssVar("--s-green") }),
          point(coords[coords.length - 1], { color: cssVar("--s-red") }),
        ]),
      });
      made.addLayer({
        id: "route-casing",
        type: "line",
        source: "route",
        layout: round,
        paint: { "line-color": casing, "line-width": 6.5, "line-opacity": 0.75 },
      });
      made.addLayer({
        id: "route",
        type: "line",
        source: "route",
        layout: round,
        paint: { "line-color": cssVar("--accent"), "line-width": 3 },
      });
      made.addLayer({
        id: "highlights",
        type: "line",
        source: "highlights",
        layout: round,
        paint: { "line-color": cssVar("--s-orange"), "line-width": 5 },
      });
      made.addLayer({
        id: "selection",
        type: "line",
        source: "selection",
        layout: round,
        paint: { "line-color": cssVar("--text-primary"), "line-width": 6, "line-opacity": 0.9 },
      });
      made.addLayer({
        id: "ends",
        type: "circle",
        source: "ends",
        paint: {
          "circle-radius": 5,
          "circle-color": ["get", "color"],
          "circle-stroke-color": casing,
          "circle-stroke-width": 2,
        },
      });
      setMap(made);
    });

    return () => {
      setMap(null);
      made.remove();
    };
  }, [coords, theme]);

  // --- colour by channel ---------------------------------------------------
  useEffect(() => {
    if (!map) return;
    map.setPaintProperty(
      "route",
      "line-gradient",
      channel ? gradientFor(channel, distance) : undefined,
    );
    map.setPaintProperty("route", "line-width", channel ? 4 : 3);
  }, [map, channel, distance]);

  // --- climbs --------------------------------------------------------------
  useEffect(() => {
    if (!map) return;
    map.getSource<GeoJSONSource>("highlights")?.setData(
      collection(highlights.map((h) => line(coords.slice(h.from, h.to + 1), { label: h.label }))),
    );
  }, [map, coords, highlights]);

  // --- selected range: drawn over the route, and zoomed to ------------------
  const zoomed = useRef(false);
  useEffect(() => {
    if (!map) return;
    const part = selection ? coords.slice(selection.from, selection.to + 1) : [];
    map
      .getSource<GeoJSONSource>("selection")
      ?.setData(collection(part.length > 1 ? [line(part)] : []));
    // Picking a part can grow the card beside the map; measure before fitting.
    map.resize();
    if (part.length > 1) {
      map.fitBounds(boundsOf(part), { padding: 48, maxZoom: 15, duration: 600 });
      zoomed.current = true;
    } else if (zoomed.current) {
      map.fitBounds(boundsOf(coords), { padding: PADDING, duration: 600 });
      zoomed.current = false;
    }
  }, [map, coords, selection]);

  // --- the scrub cursor, both ways, never through React ---------------------
  useEffect(() => {
    if (!map) return;
    const dot = document.createElement("div");
    dot.className = "map-cursor";
    dot.style.visibility = "hidden";
    const marker = new Marker({ element: dot }).setLngLat(coords[0]).addTo(map);
    const unsubscribe = cursor.subscribe((idx) => {
      const at = idx === null ? undefined : coords[idx];
      dot.style.visibility = at ? "visible" : "hidden";
      if (at) marker.setLngLat(at);
    });

    const popup = new Popup({
      closeButton: false,
      closeOnClick: false,
      className: "map-tip",
      offset: 10,
    });
    // Nearest point on screen, from a thinned-out copy of the track.
    const step = Math.max(1, Math.floor(coords.length / 4000));
    const reach = 15 ** 2;
    map.on("mousemove", (e) => {
      let nearest: number | null = null;
      let best = reach;
      for (let i = 0; i < coords.length; i += step) {
        const at = map.project(coords[i]);
        const d = (at.x - e.point.x) ** 2 + (at.y - e.point.y) ** 2;
        if (d < best) {
          best = d;
          nearest = i;
        }
      }
      cursor.set(nearest);
      const climb = map.queryRenderedFeatures(e.point, { layers: ["highlights"] })[0];
      if (climb) popup.setLngLat(e.lngLat).setText(String(climb.properties.label)).addTo(map);
      else popup.remove();
    });
    const leave = () => {
      cursor.set(null);
      popup.remove();
    };
    map.getCanvas().addEventListener("mouseleave", leave);
    return () => {
      unsubscribe();
      marker.remove();
      popup.remove();
    };
  }, [map, coords, cursor]);

  if (coords.length < 2) return <div className="empty">No GPS data (indoor or manual ride)</div>;
  if (failed) return <div className="empty">{MAP_UNAVAILABLE}</div>;
  return (
    <div ref={hostRef} role="group" aria-label="Map of the ride" className="h-full w-full" />
  );
}

function toCoordinates(latlng: Float64Array): LngLat[] {
  const out: LngLat[] = [];
  for (let i = 0; i + 1 < latlng.length; i += 2) out.push([latlng[i + 1], latlng[i]]);
  return out;
}

const line = (coordinates: LngLat[], properties = {}): GeoJSON.Feature => ({
  type: "Feature",
  properties,
  geometry: { type: "LineString", coordinates },
});

const point = (coordinates: LngLat, properties = {}): GeoJSON.Feature => ({
  type: "Feature",
  properties,
  geometry: { type: "Point", coordinates },
});

const collection = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({
  type: "FeatureCollection",
  features,
});

/**
 * Colour the trace by magnitude using a single-hue ramp — the sequential rule.
 * Low values sit near the surface, high values at full chroma, so the eye reads
 * the climbs without needing a legend.
 */
function gradientFor(
  { values, color }: MapChannel,
  distance: ArrayLike<number>,
): ExpressionSpecification {
  const base = cssVar(color);
  const surface = cssVar("--surface-2");

  const { lo, hi } = percentileRange(values, 0.02, 0.98);
  const span = hi - lo || 1;

  const n = Math.min(values.length, distance.length);
  const start = distance[0] ?? 0;
  const total = (distance[n - 1] ?? 0) - start || 1;

  // `line-progress` is normalised by DISTANCE along the line, but samples are
  // spaced by TIME. Those only coincide at constant speed, so mapping stop ->
  // sample index directly paints climbs with descent colours. Walk the distance
  // array instead.
  const STOPS = 160;
  const expr: unknown[] = ["interpolate", ["linear"], ["line-progress"]];
  let at = 0;
  for (let s = 0; s < STOPS; s++) {
    const t = s / (STOPS - 1);
    const targetDistance = start + t * total;
    while (at < n - 1 && distance[at + 1] < targetDistance) at++;
    const norm = Math.min(1, Math.max(0, (values[at] - lo) / span));
    // The low end still has to read as the route. Mixing all the way down to
    // the surface makes coasting segments vanish into a dark basemap and its
    // casing, which looks like a broken trace rather than low power. Starting
    // at 45% keeps the whole line legible while leaving clear headroom for
    // magnitude.
    expr.push(t, mix(surface, base, 0.45 + (Number.isFinite(norm) ? norm : 0) * 0.55));
  }
  return expr as ExpressionSpecification;
}

/** Trim outliers so one GPS spike doesn't flatten the whole colour range. */
function percentileRange(values: ArrayLike<number>, low: number, high: number) {
  const finite = Array.from(values).filter(Number.isFinite);
  if (finite.length === 0) return { lo: 0, hi: 1 };
  finite.sort((a, b) => a - b);
  const at = (p: number) => finite[Math.min(finite.length - 1, Math.floor(p * finite.length))];
  return { lo: at(low), hi: at(high) };
}

/** Between two #rrggbb colours. */
function mix(from: string, to: string, t: number): string {
  const channel = (hex: string, i: number) => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  const rgb = [0, 1, 2].map((i) =>
    Math.round(channel(from, i) + (channel(to, i) - channel(from, i)) * t),
  );
  return `rgb(${rgb.join(", ")})`;
}
