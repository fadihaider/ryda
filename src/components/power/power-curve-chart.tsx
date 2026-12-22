"use client";

import { useMemo } from "react";
import { Chart, type ChartSeries, type Tip } from "@/components/charts/chart";
import { LegendItem } from "@/components/ui";
import { CURVE_DURATIONS } from "@/lib/analysis/curve";

/** Durations a rider reasons about, rather than powers of ten. */
const TICKS = [1, 5, 15, 30, 60, 300, 600, 1200, 1800, 3600, 7200, 10800, 18000];
/** Every other one, for a phone, where the labels would run into each other. */
const FEW_TICKS = [1, 15, 60, 600, 1800, 7200, 18000];

export interface CurveSeries {
  label: string;
  /** CSS custom property holding this series' colour. */
  color: string;
  watts: Float32Array;
  dashed?: boolean;
}

/**
 * Mean-maximal power curve.
 *
 * The x axis is logarithmic because the interesting structure spans five
 * orders of magnitude: a 5-second sprint and a five-hour ride belong on the
 * same chart, and a linear axis would compress everything under a minute into
 * a single pixel column.
 */
export function PowerCurveChart({
  series,
  height = 300,
}: {
  series: CurveSeries[];
  height?: number;
}) {
  const { durations, data, lines } = useMemo(() => {
    // Drop leading durations no series reaches, so the curve starts where data
    // actually exists rather than at a wall of zeros.
    const reached = (i: number) => series.some((s) => (s.watts[i] ?? 0) > 0);
    const from = Math.max(0, CURVE_DURATIONS.findIndex((_, i) => reached(i)));
    let to = CURVE_DURATIONS.length - 1;
    while (to > from && !reached(to)) to--;
    const durations = CURVE_DURATIONS.slice(from, to + 1);
    return {
      durations,
      data: [
        durations,
        ...series.map((s) =>
          durations.map((_, i) => {
            const w = s.watts[from + i];
            return w > 0 ? w : null;
          }),
        ),
      ],
      lines: series.map<ChartSeries>((s) => ({
        color: s.color,
        width: s.dashed ? 1.5 : 2,
        dashed: s.dashed,
      })),
    };
  }, [series]);

  const tooltip = (i: number): Tip | null => {
    const rows = series.flatMap((s, si) => {
      const w = data[si + 1][i];
      return w ? [{ label: s.label, value: `${Math.round(w)} W`, color: s.color }] : [];
    });
    return rows.length ? { head: formatDuration(durations[i]), rows } : null;
  };

  return (
    <div>
      <div className="legend" style={{ marginBottom: 6 }}>
        {series.map((s) => (
          <LegendItem key={s.label} color={s.color} label={s.label} mark={s.dashed ? "dashed" : "line"} />
        ))}
      </div>
      <Chart
        data={data as number[][]}
        series={lines}
        height={height}
        label="Best mean power by duration"
        yLabel="watts"
        tooltip={tooltip}
        options={(o) => {
          // log10, and only as far as the data: left alone it runs on to the next decade.
          o.scales!.x = { distr: 3, range: (_u, min, max) => [min, max] };
          o.axes![0] = {
            ...o.axes![0],
            // Explicit ticks: uPlot's log scale defaults to minor ticks at 2..9
            // per decade, which collide at this width and label nothing a
            // cyclist cares about.
            splits: (u) => {
              const xs = u.data[0] as number[];
              return (u.width < 500 ? FEW_TICKS : TICKS).filter((t) => t >= xs[0] && t <= xs[xs.length - 1]);
            },
            // The log axis nulls out splits it thinks are minor before they
            // reach `values`; every tick here was chosen, so keep them all.
            filter: (_u, splits) => splits,
            values: (_u, splits) => splits.map((s) => (Number.isFinite(s) ? formatDuration(s) : "")),
          };
          return o;
        }}
      />
    </div>
  );
}

export function formatDuration(seconds: number): string {
  const s = Math.round(seconds);
  if (s < 60) return `${s}s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return rem === 0 ? `${m}m` : `${m}m${String(rem).padStart(2, "0")}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.round((s % 3600) / 60);
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}
