"use client";

import dynamic from "next/dynamic";

/**
 * MapLibre v6 is ESM-only and requires WebGL2, so it cannot be server-rendered.
 * Next 16 rejects `ssr: false` inside a Server Component, so the dynamic import
 * has to live in a Client Component — that is the entire job of this file.
 */
export const RideMapLoader = dynamic(() => import("./ride-map").then((m) => m.RideMap), {
  ssr: false,
  loading: () => <div className="empty">Loading map…</div>,
});
