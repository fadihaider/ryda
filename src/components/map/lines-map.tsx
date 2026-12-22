"use client";

import { useEffect, useRef, useState } from "react";
import type { GeoJSONSource, Map as MlMap } from "maplibre-gl";
import type { LatLng } from "@/lib/analysis/track";
import { cssVar, useTheme } from "@/lib/theme";
import { boundsOf, createMap, MAP_UNAVAILABLE } from "./base";
import "maplibre-gl/dist/maplibre-gl.css";

export interface MapLine {
  id: string;
  points: LatLng[];
  /** 0 to 1. Default 1. */
  opacity?: number;
  /** Draw it, but leave it out of the opening view. */
  outlying?: boolean;
}

export interface LinesMapProps {
  lines: MapLine[];
  /** What the map shows, for screen readers. */
  label: string;
  /** Pixels. Default 3, a route you are meant to look at. "heat" suits hundreds. */
  weight?: number | "heat";
}

/**
 * Many tracks on one map in the accent colour, fitted to view. Faint ones stack
 * up where they overlap.
 *
 * The map is made once per theme. A new `lines` replaces the drawn lines and
 * refits only when they cover somewhere else. Keep `lines` stable between
 * renders. Fills its parent, which should carry the `map` class.
 */
export function LinesMap({ lines, label, weight = 3 }: LinesMapProps) {
  const hostRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef(lines);
  const drawRef = useRef<() => void>(() => {});
  const [failed, setFailed] = useState(false);
  const theme = useTheme();

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const opening = view(linesRef.current);
    const map: MlMap | null = createMap(host, theme, opening, 24);
    if (!map) {
      setFailed(true);
      return;
    }

    let fitted = JSON.stringify(opening);
    drawRef.current = () => {
      const source = map.getSource<GeoJSONSource>("lines");
      if (!source) return;
      source.setData({
        type: "FeatureCollection",
        features: linesRef.current.map((line) => ({
          type: "Feature",
          properties: { opacity: line.opacity ?? 1 },
          geometry: { type: "LineString", coordinates: toLngLat(line.points) },
        })),
      });
      const bounds = view(linesRef.current);
      const key = JSON.stringify(bounds);
      if (!bounds || key === fitted) return;
      map.fitBounds(bounds, { padding: 24, duration: 400 });
      fitted = key;
    };

    map.once("style.load", () => {
      map.addSource("lines", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "lines",
        type: "line",
        source: "lines",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": cssVar("--accent"),
          "line-opacity": ["get", "opacity"],
          "line-width":
            weight === "heat"
              ? ["interpolate", ["linear"], ["zoom"], 8, 1.2, 14, 2.4, 18, 4]
              : weight,
        },
      });
      drawRef.current();
    });

    return () => {
      drawRef.current = () => {};
      map.remove();
    };
  }, [theme, weight]);

  useEffect(() => {
    linesRef.current = lines;
    drawRef.current();
  }, [lines]);

  if (failed) return <div className="empty">{MAP_UNAVAILABLE}</div>;
  return <div ref={hostRef} role="group" aria-label={label} className="h-full w-full" />;
}

const toLngLat = (points: LatLng[]) => points.map(([lat, lng]) => [lng, lat] as [number, number]);

function view(lines: MapLine[]) {
  const coords = lines.filter((l) => !l.outlying).flatMap((l) => toLngLat(l.points));
  return coords.length > 0 ? boundsOf(coords) : undefined;
}
