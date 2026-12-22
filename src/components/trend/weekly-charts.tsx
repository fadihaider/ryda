"use client";

import { useMemo, useState } from "react";
import { dayX, Plot, type PlotSeries } from "@/components/charts/plot";
import { Key, Panel, Segmented } from "@/components/ui";
import { HEART_RATE_ZONES } from "@/lib/analysis/zones";
import { day, hours, km } from "@/lib/format";
import type { Week } from "./weekly";

/** Bars are centred on the middle of their week, not on its Monday. */
const weekX = (weeks: Week[]) => weeks.map((w) => dayX(w.week) + 3 * 86_400);

const fromZero = (_min: number, max: number): [number, number] => [0, max * 1.05 || 1];
const tick = (v: number) => String(+v.toFixed(1));
const hourTick = (v: number) => `${tick(v)} h`;

const MEASURES = [
  { value: "distance", label: "Distance", pick: (w: Week) => w.distanceMeters / 1000, format: (v: number) => `${tick(v)} km` },
  { value: "time", label: "Time", pick: (w: Week) => w.movingSeconds / 3600, format: hourTick },
  { value: "climbing", label: "Climbing", pick: (w: Week) => w.elevationGainMeters, format: (v: number) => `${tick(v)} m` },
  { value: "load", label: "Load", pick: (w: Week) => w.load, format: tick },
];

const weekOf = (w: Week) => <span className="text-[12px] text-ink-muted">Week of {day(w.week)}</span>;

export function WeeklyVolume({ weeks }: { weeks: Week[] }) {
  const [measureId, setMeasureId] = useState(MEASURES[0].value);
  const measure = MEASURES.find((m) => m.value === measureId)!;
  const x = useMemo(() => weekX(weeks), [weeks]);
  const series = useMemo<PlotSeries[]>(
    () => [{ color: "--ch-wbal", kind: "bars", values: weeks.map(measure.pick) }],
    [weeks, measure],
  );

  return (
    <Panel
      title="Weekly volume"
      aside={
        <Segmented
          label="Measure"
          options={MEASURES}
          value={measure.value}
          onChange={setMeasureId}
        />
      }
      note="Weeks run Monday to Sunday. Climbing comes from the altitude trace, so it is only as good as that is. Load is heart-rate load where a threshold is set, otherwise modelled from power."
    >
      <Plot
        x={x}
        series={series}
        format={measure.format}
        yRange={fromZero}
        label={`${measure.label} per week`}
        readout={(i) => {
          const w = weeks[i];
          return (
            <>
              {weekOf(w)}
              <Key label="Rides">{w.rides}</Key>
              <Key label="Distance">{km(w.distanceMeters)} km</Key>
              <Key label="Time">{hours(w.movingSeconds)}</Key>
              <Key label="Climbing">{Math.round(w.elevationGainMeters)} m</Key>
              <Key label="Load">{Math.round(w.load)}</Key>
            </>
          );
        }}
      />
    </Panel>
  );
}

export function WeeklyZones({ weeks }: { weeks: Week[] }) {
  const x = useMemo(() => weekX(weeks), [weeks]);
  const hasZones = weeks.some((w) => w.zoneSeconds.some((s) => s > 0));
  // Bars overlap in series order, so each zone is drawn as the running total up
  // to and including it, highest zone first.
  const series = useMemo<PlotSeries[]>(
    () =>
      HEART_RATE_ZONES.map((zone, k) => ({
        color: zone.token,
        kind: "bars" as const,
        values: weeks.map((w) => w.zoneSeconds.slice(0, k + 1).reduce((a, b) => a + b, 0) / 3600),
      })).reverse(),
    [weeks],
  );

  return (
    <Panel
      title="Time in heart-rate zones"
      note="Measured heart rate, moving time only, zones set from your threshold heart rate."
    >
      {hasZones ? (
        <Plot
          x={x}
          series={series}
          format={hourTick}
          yRange={fromZero}
          label="Hours in each heart-rate zone per week"
          readout={(i) => (
            <>
              {weekOf(weeks[i])}
              {HEART_RATE_ZONES.map((zone, k) => (
                <Key key={zone.index} color={zone.token} label={zone.name}>
                  {hours(weeks[i].zoneSeconds[k])}
                </Key>
              ))}
            </>
          )}
        />
      ) : (
        <p className="px-4 py-6 text-[13px] text-ink-muted">
          No rides in this period have zone times. A threshold heart rate in the rider
          settings (on any ride page) unlocks them.
        </p>
      )}
    </Panel>
  );
}
