"use client";

import { useMemo } from "react";
import { Chart, dayX, type ChartSeries, type Tip } from "@/components/charts/chart";
import { Card, Empty } from "@/components/ui";
import { day } from "@/lib/format";
import type { RideSummary } from "@/lib/store/rides";
import { dayNumber, trailingMean } from "./weekly";

const SERIES: ChartSeries[] = [
  { color: "--ch-speed", kind: "points" },
  { color: "--ch-speed", kind: "line", width: 2 },
];

/** Metres travelled per heartbeat. Each ride's mean also averages the 42 days before it. */
export function EfficiencyChart({ rides, from }: { rides: RideSummary[]; from: string | null }) {
  const { points, data } = useMemo(() => {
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
    const data = [
      points.map((p) => dayX(p.ride.localDate)),
      points.map((p) => p.value),
      points.map((p) => p.mean),
    ];
    return { points, data };
  }, [rides, from]);

  const tooltip = (i: number): Tip | null => {
    const p = points[i];
    if (!p) return null;
    return {
      head: `${day(p.ride.localDate)} · ${p.ride.name}`,
      rows: [
        { label: "Ride", value: `${p.value.toFixed(2)} m/beat`, color: "--ch-speed" },
        ...(p.mean !== null ? [{ label: "42-day mean", value: p.mean.toFixed(2) }] : []),
      ],
    };
  };

  return (
    <Card
      title="Efficiency"
      hint="metres per heartbeat · line is the 42-day mean"
      note="Metres covered for each heartbeat: higher means more distance for the same effort. Wind, hills, stops and heat all move it, so look for the direction of the line over weeks, not for a single ride. The line appears once three rides fall in its 42 days."
    >
      {points.length === 0 ? (
        <Empty>No rides in this period have heart rate.</Empty>
      ) : (
          <Chart
            data={data}
            series={SERIES}
            height={210}
            label="Metres per heartbeat for each ride"
            xTime
            yLabel="m / beat"
            yFormat={(v) => v.toFixed(2)}
            tooltip={tooltip}
          />
      )}
    </Card>
  );
}
