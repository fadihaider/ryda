"use client";

import { useMemo } from "react";
import { dayX, Plot, type PlotSeries } from "@/components/charts/plot";
import { Key, Panel } from "@/components/ui";
import { day } from "@/lib/format";
import type { RideSummary } from "@/lib/store/rides";
import { dayNumber, trailingMean } from "./weekly";

const format = (v: number) => v.toFixed(2);

/** Metres travelled per heartbeat. Each ride's mean also averages the 42 days before it. */
export function EfficiencyChart({ rides, from }: { rides: RideSummary[]; from: string | null }) {
  const { points, x, series } = useMemo(() => {
    const all = rides
      .filter((r) => r.meanHeartRate && r.movingSeconds > 0 && r.distanceMeters > 0)
      .sort((a, b) => a.localDate.localeCompare(b.localDate))
      .map((r) => ({ ride: r, value: r.distanceMeters / (r.meanHeartRate! * (r.movingSeconds / 60)) }));
    // The mean is taken over every ride, then windowed, so it does not restart at the edge.
    const mean = trailingMean(
      all.map((p) => dayNumber(p.ride.localDate)),
      all.map((p) => p.value),
    );
    const points = all
      .map((p, i) => ({ ...p, mean: mean[i] }))
      .filter((p) => from === null || p.ride.localDate >= from);
    const series: PlotSeries[] = [
      { color: "--ch-hr", kind: "points", values: points.map((p) => p.value) },
      { color: "--ch-hr", kind: "line", values: points.map((p) => p.mean), dashed: true },
    ];
    return { points, x: points.map((p) => dayX(p.ride.localDate)), series };
  }, [rides, from]);

  return (
    <Panel
      title="Efficiency"
      note="Metres covered for each heartbeat: higher means more distance for the same effort. Wind, hills, stops and heat all move it, so look for the direction of the dashed line over weeks, not for a single ride. The line appears once three rides fall in its 42 days."
    >
      {points.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-ink-muted">
          No rides in this period have heart rate.
        </p>
      ) : (
        <Plot
          x={x}
          series={series}
          format={format}
          label="Metres per heartbeat for each ride"
          readout={(i) => (
            <>
              <span className="text-[12px] text-ink-muted">
                {points[i].ride.name}, {day(points[i].ride.localDate)}
              </span>
              <Key color="--ch-hr" label="Ride">
                {points[i].value.toFixed(2)} m/beat
              </Key>
              {points[i].mean !== null ? (
                <Key label="42-day mean">{points[i].mean!.toFixed(2)}</Key>
              ) : null}
            </>
          )}
        />
      )}
    </Panel>
  );
}
