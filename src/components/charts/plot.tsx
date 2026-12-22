"use client";

import { useEffect, useRef, useState } from "react";
import uPlot from "uplot";
import "uplot/dist/uPlot.min.css";

const DAY = 86_400;

export interface PlotSeries {
  /** CSS custom property, e.g. "--ch-hr". */
  color: string;
  kind: "line" | "points" | "bars";
  values: (number | null)[];
  dashed?: boolean;
}

/** Epoch seconds of a local calendar day, for `x`. */
export const dayX = (localDate: string) => Date.parse(`${localDate.slice(0, 10)}T00:00:00`) / 1000;

/**
 * One uPlot chart on a calendar axis, in the app's colours.
 *
 * Every series shares the y axis, so they must share a unit. `readout` is drawn
 * above the chart for the hovered index, or for the last one when nothing is
 * hovered, and doubles as the legend.
 *
 * Bars are drawn in series order over each other: to stack, pass running totals
 * with the tallest first. Keep `x`, `series` and `format` stable between renders;
 * the chart is rebuilt whenever one changes.
 */
export function Plot({
  x,
  series,
  readout,
  format = String,
  yRange,
  height = 220,
  label,
}: {
  x: number[];
  series: PlotSeries[];
  readout: (index: number) => React.ReactNode;
  /** Formats a y-axis tick. */
  format?: (value: number) => string;
  /** Given the data's extent, the axis extent. Bars should start at zero. */
  yRange?: (min: number, max: number) => [number, number];
  height?: number;
  /** What the chart shows, for screen readers. */
  label: string;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host || x.length === 0) return;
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
        height,
        legend: { show: false },
        padding: [10, 28, 0, 0],
        cursor: { y: false, points: { show: false }, drag: { x: false, y: false } },
        scales: {
          // Room for half a bar at either end. Taken from the data and not from
          // the arguments, because uPlot stretches a single day to years.
          x: { time: true, range: () => pad(x[0], x[x.length - 1]) },
          y: { range: (_u, min, max) => (min == null ? [0, 1] : (yRange?.(min, max) ?? spread(min, max))) },
        },
        axes: [
          {
            ...axis,
            ticks: { stroke: v("--line-axis"), width: 1 },
            size: 30,
            incrs: [1, 2, 7, 14, 30, 91, 182, 365].map((d) => d * DAY),
            values: (_u, splits) => {
              const span = splits.length > 1 ? splits[1] - splits[0] : DAY;
              return splits.map((t) =>
                new Date(t * 1000).toLocaleDateString(
                  "en-GB",
                  span >= 300 * DAY
                    ? { year: "numeric" }
                    : span >= 25 * DAY
                      ? { month: "short", year: "2-digit" }
                      : { day: "numeric", month: "short" },
                ),
              );
            },
          },
          {
            ...axis,
            ticks: { show: false },
            size: 52,
            values: (_u, splits) => splits.map(format),
          },
        ],
        series: [
          {},
          ...series.map((s): uPlot.Series => {
            const color = v(s.color);
            const base = { stroke: color, spanGaps: true };
            if (s.kind === "bars") {
              return {
                ...base,
                fill: color,
                width: 0,
                points: { show: false },
                paths: uPlot.paths.bars!({ size: [0.75, 40], radius: 0.1 }),
              };
            }
            return {
              ...base,
              width: s.kind === "line" ? 2 : 0,
              dash: s.dashed ? [4, 4] : undefined,
              paths: s.kind === "points" ? () => null : undefined,
              points: { show: s.kind === "points", size: 7, fill: color, stroke: color },
            };
          }),
        ],
        hooks: { setCursor: [(u) => setHovered(u.cursor.idx ?? null)] },
      },
      [x, ...series.map((s) => s.values)] as uPlot.AlignedData,
      host,
    );
    const resize = new ResizeObserver(() => plot.setSize({ width: host.clientWidth, height }));
    resize.observe(host);
    return () => {
      resize.disconnect();
      plot.destroy();
    };
    // yRange only frames the data it was written for, so it follows the series.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [x, series, format, height]);

  const index = hovered !== null && hovered < x.length ? hovered : x.length - 1;
  return (
    <div>
      <div className="flex min-h-[34px] flex-wrap items-center gap-x-5 gap-y-1 px-4 pb-1 pt-3">
        {index >= 0 ? readout(index) : null}
      </div>
      <div ref={hostRef} role="img" aria-label={label} className="w-full" style={{ height }} />
    </div>
  );
}

function pad(min: number, max: number): [number, number] {
  const by = Math.max(DAY * 3, (max - min) * 0.02);
  return [min - by, max + by];
}

function spread(min: number, max: number): [number, number] {
  const by = (max - min || Math.abs(max) || 1) * 0.1;
  return [min - by, max + by];
}
