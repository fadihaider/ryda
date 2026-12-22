"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import uPlot from "uplot";
import { Key } from "@/components/ui";
import type { TimeGap } from "./gap";
import "uplot/dist/uPlot.min.css";

const HEIGHT = 200;

/** The gap between two attempts over distance, in the same style as `Plot`. */
export function GapChart({ gap }: { gap: TimeGap }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);
  const km = useMemo(() => gap.metres.map((m) => m / 1000), [gap]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const css = getComputedStyle(host);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const axis = {
      stroke: v("--ink-muted"),
      grid: { stroke: v("--line-grid"), width: 1 },
      font: "11px var(--font-sans, system-ui)",
    };
    const plot = new uPlot(
      {
        width: host.clientWidth,
        height: HEIGHT,
        legend: { show: false },
        padding: [10, 28, 0, 0],
        cursor: { y: false, points: { show: false }, drag: { x: false, y: false } },
        scales: {
          x: { time: false },
          // Always includes zero, where the attempts are level.
          y: {
            range: (_u, min, max) => {
              const by = Math.max(5, (Math.max(max, 0) - Math.min(min, 0)) * 0.1);
              return [Math.min(min, 0) - by, Math.max(max, 0) + by];
            },
          },
        },
        axes: [
          {
            ...axis,
            ticks: { stroke: v("--line-axis"), width: 1 },
            size: 30,
            values: (_u, splits) => splits.map((s) => `${+s.toFixed(1)} km`),
          },
          {
            ...axis,
            ticks: { show: false },
            size: 52,
            values: (_u, splits) => splits.map((s) => `${s > 0 ? "+" : ""}${Math.round(s)} s`),
          },
        ],
        series: [
          {},
          { stroke: v("--ride-1"), width: 2, points: { show: false } },
          { stroke: v("--ink-muted"), width: 1, dash: [4, 4], points: { show: false } },
        ],
        hooks: { setCursor: [(u) => setHovered(u.cursor.idx ?? null)] },
      },
      [km, gap.seconds, km.map(() => 0)],
      host,
    );
    const resize = new ResizeObserver(() => plot.setSize({ width: host.clientWidth, height: HEIGHT }));
    resize.observe(host);
    return () => {
      resize.disconnect();
      plot.destroy();
    };
  }, [km, gap]);

  const i = hovered ?? km.length - 1;
  const seconds = Math.round(gap.seconds[i]);
  return (
    <div>
      <div className="flex min-h-[34px] flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-1 pt-3">
        <Key label="At">{`${km[i].toFixed(1)} km`}</Key>
        <Key color="--ride-1" label="A is">
          {seconds === 0 ? "level with B" : `${Math.abs(seconds)} s ${seconds > 0 ? "behind" : "ahead of"} B`}
        </Key>
      </div>
      <div
        ref={hostRef}
        role="img"
        aria-label="Time gap between the two attempts over distance, in seconds"
        className="w-full"
        style={{ height: HEIGHT }}
      />
    </div>
  );
}
