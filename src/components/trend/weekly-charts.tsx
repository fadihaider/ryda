"use client";

import { useMemo, useState } from "react";
import { Chart, dayX, fromZero, type ChartSeries, type Tip } from "@/components/charts/chart";
import { Card, Empty, LegendItem, Segmented } from "@/components/ui";
import { HEART_RATE_ZONES } from "@/lib/analysis/zones";
import { day, hours, km } from "@/lib/format";
import type { Week } from "./weekly";

/** Bars are centred on the middle of their week, not on its Monday. */
const weekX = (weeks: Week[]) => weeks.map((w) => dayX(w.week) + 3 * 86_400);

const MEASURES = [
  { value: "distance", label: "Distance", unit: "km", pick: (w: Week) => w.distanceMeters / 1000 },
  { value: "time", label: "Time", unit: "h", pick: (w: Week) => w.movingSeconds / 3600 },
  { value: "climbing", label: "Climbing", unit: "m", pick: (w: Week) => w.elevationGainMeters },
  { value: "load", label: "Load", unit: "load", pick: (w: Week) => w.load },
];

const BARS = (color: string): ChartSeries[] => [{ color, kind: "bars" }];

export function WeeklyVolume({ weeks }: { weeks: Week[] }) {
  const [measureId, setMeasureId] = useState(MEASURES[0].value);
  const measure = MEASURES.find((m) => m.value === measureId)!;
  const data = useMemo(() => [weekX(weeks), weeks.map(measure.pick)], [weeks, measure]);
  const series = useMemo(() => BARS("--ch-speed"), []);

  const tooltip = (i: number): Tip | null => {
    const w = weeks[i];
    if (!w) return null;
    return {
      head: `Week of ${day(w.week)}`,
      rows: [
        { label: "Rides", value: String(w.rides) },
        { label: "Distance", value: `${km(w.distanceMeters)} km` },
        { label: "Time", value: hours(w.movingSeconds) },
        { label: "Climbing", value: `${Math.round(w.elevationGainMeters)} m` },
        { label: "Load", value: String(Math.round(w.load)) },
      ],
    };
  };

  return (
    <Card
      title="Weekly volume"
      aside={<Segmented label="Measure" options={MEASURES} value={measure.value} onChange={setMeasureId} />}
      note="Weeks run Monday to Sunday. Climbing comes from the altitude trace. Load is heart-rate load where a threshold is set, otherwise modelled from power."
    >
      <Chart
        data={data}
        series={series}
        height={200}
        label={`${measure.label} per week`}
        xTime
        yRange={fromZero}
        yLabel={measure.unit}
        tooltip={tooltip}
      />
    </Card>
  );
}

export function WeeklyZones({ weeks }: { weeks: Week[] }) {
  const hasZones = weeks.some((w) => w.zoneSeconds.some((s) => s > 0));
  // Bars overlap in series order, so each zone is drawn as the running total up
  // to and including it, highest zone first.
  const { data, series } = useMemo(() => {
    const zones = HEART_RATE_ZONES.map((zone, k) => ({
      zone,
      values: weeks.map((w) => w.zoneSeconds.slice(0, k + 1).reduce((a, b) => a + b, 0) / 3600),
    })).reverse();
    return {
      data: [weekX(weeks), ...zones.map((z) => z.values)],
      series: zones.map((z): ChartSeries => ({ color: z.zone.token, kind: "stack" })),
    };
  }, [weeks]);

  const tooltip = (i: number): Tip | null => {
    const w = weeks[i];
    if (!w) return null;
    return {
      head: `Week of ${day(w.week)}`,
      rows: HEART_RATE_ZONES.map((zone, k) => ({
        label: zone.name,
        value: hours(w.zoneSeconds[k]),
        color: zone.token,
      })),
    };
  };

  return (
    <Card
      title="Weekly time in zones"
      hint="heart rate, moving time"
      note="Measured heart rate, zones set from your threshold heart rate."
    >
      {hasZones ? (
        <>
          <div className="legend" style={{ marginBottom: 6 }}>
            {HEART_RATE_ZONES.map((zone) => (
              <LegendItem key={zone.index} mark="dot" color={zone.token} label={`Z${zone.index} ${zone.name}`} />
            ))}
          </div>
          <Chart
            data={data}
            series={series}
            height={200}
            label="Hours in each heart-rate zone per week"
            xTime
            yRange={fromZero}
            yLabel="h"
            tooltip={tooltip}
          />
        </>
      ) : (
        <Empty>
          No rides in this period have zone times. A threshold heart rate in Settings
          unlocks them.
        </Empty>
      )}
    </Card>
  );
}
