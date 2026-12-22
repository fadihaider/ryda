"use client";

import dynamic from "next/dynamic";

/** MapLibre needs WebGL2 and cannot be server-rendered; see ride/map-loader.tsx. */
export const LinesMapLoader = dynamic(() => import("./lines-map").then((m) => m.LinesMap), {
  ssr: false,
  loading: () => <div className="empty">Loading map…</div>,
});
