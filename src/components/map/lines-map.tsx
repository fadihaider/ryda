"use client";

import { useEffect, useRef } from "react";
import { Map as MlMap, NavigationControl, type GeoJSONSource } from "maplibre-gl";
import type { LatLng } from "@/lib/analysis/track";
import { boundsOf, mapStyle } from "./base";
import "maplibre-gl/dist/maplibre-gl.css";

export interface MapLine {
  id: string;
  points: LatLng[];
  /** CSS custom property, e.g. "--ch-wbal". */
  color: string;
  /** Pixels. Default 2. */
  width?: number;
  /** 0 to 1. Default 1. */
  opacity?: number;
  /** Draw it, but leave it out of the opening view. */
  outlying?: boolean;
}

/**
 * Many lines on one map, fitted to view.
 *
 * The map is made once. A new `lines` replaces the drawn lines and refits only
 * when they cover somewhere else. Keep `lines` stable between renders.
 */
export function LinesMap({ lines, label }: { lines: MapLine[]; label: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const linesRef = useRef(lines);
  const drawRef = useRef<() => void>(() => {});

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const map = new MlMap({
      container: host,
      style: mapStyle(),
      attributionControl: { compact: true },
    });
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    map.scrollZoom.setWheelZoomRate(1 / 300);

    let fitted = "";
    drawRef.current = () => {
      const source = map.getSource<GeoJSONSource>("lines");
      if (!source) return;
      const style = getComputedStyle(host);
      const drawn = linesRef.current.map((l) => ({
        line: l,
        coordinates: l.points.map(([lat, lng]) => [lng, lat] as [number, number]),
      }));
      source.setData({
        type: "FeatureCollection",
        features: drawn.map(({ line, coordinates }) => ({
          type: "Feature",
          properties: {
            color: style.getPropertyValue(line.color).trim(),
            width: line.width ?? 2,
            opacity: line.opacity ?? 1,
          },
          geometry: { type: "LineString", coordinates },
        })),
      });
      if (drawn.length === 0) return;
      const bounds = boundsOf(
        drawn.filter((d) => !d.line.outlying).flatMap((d) => d.coordinates),
      );
      const key = JSON.stringify(bounds);
      if (key === fitted) return;
      map.fitBounds(bounds, { padding: 32, duration: fitted ? 400 : 0 });
      fitted = key;
    };

    map.on("load", () => {
      map.addSource("lines", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({
        id: "lines",
        type: "line",
        source: "lines",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["get", "width"],
          "line-opacity": ["get", "opacity"],
        },
      });
      drawRef.current();
    });

    return () => {
      drawRef.current = () => {};
      map.remove();
    };
  }, []);

  useEffect(() => {
    linesRef.current = lines;
    drawRef.current();
  }, [lines]);

  return <div ref={hostRef} role="group" aria-label={label} className="h-full w-full" />;
}
