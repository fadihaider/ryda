/**
 * The basemap: a small MapLibre style over OpenFreeMap's OpenMapTiles vector
 * tiles, tuned so the route in the accent colour is the loudest thing on the
 * map. Cycleways are the one thing on it that is tinted.
 *
 * OpenFreeMap: no API key, no account, no request cap, commercial use allowed.
 * The address is an env var because the public instance is donation-funded; if it
 * ever goes away their weekly planet dumps can be self-hosted at the same paths.
 */
import type { StyleSpecification, ExpressionSpecification, LayerSpecification } from "maplibre-gl";
import type { Theme } from "@/lib/theme";

const TILES = process.env.NEXT_PUBLIC_MAP_TILES ?? "https://tiles.openfreemap.org";

interface Pal {
  bg: string;
  land: string; // residential / built-up
  park: string;
  wood: string;
  water: string;
  waterLine: string;
  building: string;
  minor: string;
  major: string;
  majorCase: string;
  motorway: string;
  path: string;
  cycle: string;
  rail: string;
  boundary: string;
  label: string;
  labelStrong: string;
  halo: string;
  waterLabel: string;
}

const DARK: Pal = {
  bg: "#121314",
  land: "#151618",
  park: "#14201a",
  wood: "#132019",
  water: "#0d1822",
  waterLine: "#11202d",
  building: "#1b1d20",
  minor: "#25282b",
  major: "#33373b",
  majorCase: "#121314",
  motorway: "#42464b",
  path: "#2b2f33",
  cycle: "#1f6e5f",
  rail: "#2a2d31",
  boundary: "#3a3e44",
  label: "#7d8186",
  labelStrong: "#a9adb2",
  halo: "#121314",
  waterLabel: "#3f5a70",
};

const LIGHT: Pal = {
  bg: "#f1f1ee",
  land: "#ebebe7",
  park: "#e1eadb",
  wood: "#dbe6d3",
  water: "#cddbe5",
  waterLine: "#b8ccdb",
  building: "#e2e2de",
  minor: "#ffffff",
  major: "#ffffff",
  majorCase: "#d5d5cf",
  motorway: "#f6ecd8",
  path: "#cfcfc8",
  cycle: "#5fb7a2",
  rail: "#cfcfca",
  boundary: "#b9b9b2",
  label: "#7b7b76",
  labelStrong: "#4a4a46",
  halo: "#f1f1ee",
  waterLabel: "#6c8aa0",
};

const lineGeom: ExpressionSpecification = [
  "match",
  ["geometry-type"],
  ["LineString", "MultiLineString"],
  true,
  false,
];
const polyGeom: ExpressionSpecification = [
  "match",
  ["geometry-type"],
  ["Polygon", "MultiPolygon"],
  true,
  false,
];
const name: ExpressionSpecification = ["coalesce", ["get", "name:latin"], ["get", "name"]];
const isCycleway: ExpressionSpecification = [
  "any",
  ["==", ["get", "subclass"], "cycleway"],
  ["==", ["get", "bicycle"], "designated"],
];
const zw = (pairs: [number, number][]): ExpressionSpecification =>
  ["interpolate", ["exponential", 1.5], ["zoom"], ...pairs.flat()] as ExpressionSpecification;

export function mapStyle(theme: Theme): StyleSpecification {
  const p = theme === "dark" ? DARK : LIGHT;
  const src = "openmaptiles";
  const layers: LayerSpecification[] = [
    { id: "bg", type: "background", paint: { "background-color": p.bg } },
    {
      id: "landuse",
      type: "fill",
      source: src,
      "source-layer": "landuse",
      filter: [
        "match",
        ["get", "class"],
        ["residential", "suburb", "neighbourhood", "commercial", "industrial", "retail"],
        true,
        false,
      ],
      paint: { "fill-color": p.land },
    },
    {
      id: "wood",
      type: "fill",
      source: src,
      "source-layer": "landcover",
      filter: ["match", ["get", "class"], ["wood", "forest"], true, false],
      paint: {
        "fill-color": p.wood,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.6, 12, 1],
      },
    },
    {
      id: "grass",
      type: "fill",
      source: src,
      "source-layer": "landcover",
      filter: ["match", ["get", "class"], ["grass", "farmland", "wetland"], true, false],
      paint: { "fill-color": p.park, "fill-opacity": 0.45 },
    },
    {
      id: "park",
      type: "fill",
      source: src,
      "source-layer": "park",
      filter: polyGeom,
      paint: { "fill-color": p.park },
    },
    {
      id: "water",
      type: "fill",
      source: src,
      "source-layer": "water",
      filter: ["all", polyGeom, ["!=", ["get", "brunnel"], "tunnel"]],
      paint: { "fill-color": p.water },
    },
    {
      id: "waterway",
      type: "line",
      source: src,
      "source-layer": "waterway",
      filter: lineGeom,
      paint: {
        "line-color": p.waterLine,
        "line-width": zw([
          [10, 0.6],
          [16, 2.5],
        ]),
      },
    },
    {
      id: "building",
      type: "fill",
      source: src,
      "source-layer": "building",
      minzoom: 14,
      paint: {
        "fill-color": p.building,
        "fill-opacity": ["interpolate", ["linear"], ["zoom"], 14, 0, 15, 1],
      },
    },
    // trails and paths: dashed; cycleways: solid tinted (this is a cycling app)
    {
      id: "path",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 12,
      filter: [
        "all",
        lineGeom,
        ["match", ["get", "class"], ["path", "track"], true, false],
        ["!", isCycleway],
      ],
      layout: { "line-cap": "round" },
      paint: {
        "line-color": p.path,
        "line-width": zw([
          [12, 0.6],
          [18, 2],
        ]),
        "line-dasharray": [2, 2],
      },
    },
    {
      id: "minor",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 11,
      filter: ["all", lineGeom, ["match", ["get", "class"], ["minor", "service"], true, false]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": p.minor,
        "line-width": zw([
          [11, 0.4],
          [14, 1.6],
          [18, 10],
        ]),
      },
    },
    {
      id: "cycleway",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 11,
      filter: ["all", lineGeom, isCycleway],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": p.cycle,
        "line-width": zw([
          [11, 0.6],
          [14, 1.4],
          [18, 4],
        ]),
        "line-opacity": 0.9,
      },
    },
    {
      id: "major-case",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 12,
      filter: [
        "all",
        lineGeom,
        ["match", ["get", "class"], ["primary", "secondary", "tertiary", "trunk"], true, false],
      ],
      layout: { "line-join": "round" },
      paint: {
        "line-color": p.majorCase,
        "line-width": zw([
          [12, 2],
          [14, 4],
          [18, 22],
        ]),
      },
    },
    {
      id: "major",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 6,
      filter: [
        "all",
        lineGeom,
        ["match", ["get", "class"], ["primary", "secondary", "tertiary", "trunk"], true, false],
      ],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": p.major,
        "line-width": zw([
          [6, 0.4],
          [10, 1],
          [14, 2.8],
          [18, 18],
        ]),
      },
    },
    {
      id: "motorway",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 5,
      filter: ["all", lineGeom, ["==", ["get", "class"], "motorway"]],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": p.motorway,
        "line-width": zw([
          [5, 0.5],
          [10, 1.4],
          [14, 3.4],
          [18, 22],
        ]),
      },
    },
    {
      id: "rail",
      type: "line",
      source: src,
      "source-layer": "transportation",
      minzoom: 11,
      filter: [
        "all",
        lineGeom,
        ["match", ["get", "class"], ["rail", "transit"], true, false],
        ["!=", ["get", "brunnel"], "tunnel"],
      ],
      paint: {
        "line-color": p.rail,
        "line-width": zw([
          [11, 0.6],
          [18, 2.5],
        ]),
        "line-dasharray": [4, 3],
      },
    },
    {
      id: "boundary",
      type: "line",
      source: src,
      "source-layer": "boundary",
      filter: [
        "all",
        ["<=", ["coalesce", ["get", "admin_level"], 99], 4],
        ["!=", ["get", "maritime"], 1],
      ],
      paint: { "line-color": p.boundary, "line-width": 0.8, "line-dasharray": [3, 2] },
    },
    // labels: sparse, quiet
    {
      id: "water-label",
      type: "symbol",
      source: src,
      "source-layer": "water_name",
      filter: ["match", ["geometry-type"], ["Point", "MultiPoint"], true, false],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Italic"],
        "text-size": 11,
        "text-max-width": 6,
      },
      paint: { "text-color": p.waterLabel, "text-halo-color": p.halo, "text-halo-width": 1 },
    },
    {
      id: "road-label",
      type: "symbol",
      source: src,
      "source-layer": "transportation_name",
      minzoom: 13,
      filter: [
        "match",
        ["get", "class"],
        ["primary", "secondary", "tertiary", "trunk", "minor"],
        true,
        false,
      ],
      layout: {
        "symbol-placement": "line",
        "text-field": name,
        "text-font": ["Noto Sans Regular"],
        "text-size": 10,
        "symbol-spacing": 400,
      },
      paint: { "text-color": p.label, "text-halo-color": p.halo, "text-halo-width": 1.2 },
    },
    {
      id: "place-minor",
      type: "symbol",
      source: src,
      "source-layer": "place",
      minzoom: 11,
      filter: [
        "match",
        ["get", "class"],
        ["suburb", "neighbourhood", "hamlet", "quarter"],
        true,
        false,
      ],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Regular"],
        "text-size": 10,
        "text-transform": "uppercase",
        "text-letter-spacing": 0.08,
        "text-max-width": 8,
      },
      paint: { "text-color": p.label, "text-halo-color": p.halo, "text-halo-width": 1.2 },
    },
    {
      id: "place-village",
      type: "symbol",
      source: src,
      "source-layer": "place",
      minzoom: 9,
      filter: ["match", ["get", "class"], ["village", "town"], true, false],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Regular"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 9, 10, 14, 13],
        "text-max-width": 8,
      },
      paint: { "text-color": p.labelStrong, "text-halo-color": p.halo, "text-halo-width": 1.4 },
    },
    {
      id: "place-city",
      type: "symbol",
      source: src,
      "source-layer": "place",
      maxzoom: 15,
      filter: ["==", ["get", "class"], "city"],
      layout: {
        "text-field": name,
        "text-font": ["Noto Sans Bold"],
        "text-size": ["interpolate", ["linear"], ["zoom"], 4, 11, 12, 16],
        "text-max-width": 8,
      },
      paint: { "text-color": p.labelStrong, "text-halo-color": p.halo, "text-halo-width": 1.6 },
    },
  ];
  return {
    version: 8,
    glyphs: `${TILES}/fonts/{fontstack}/{range}.pbf`,
    sources: { [src]: { type: "vector", url: `${TILES}/planet` } },
    layers,
  };
}
