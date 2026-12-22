"use client";

import { useMemo } from "react";
import { Chart, dayX, fromZero, type ChartProps, type ChartSeries, type Tip } from "@/components/charts/chart";
import { Empty, LegendItem } from "@/components/ui";
import type { TrainingLoadPoint } from "@/lib/analysis/training-load";
import { day } from "@/lib/format";

const LINES: ChartSeries[] = [
  { color: "--ch-fitness", width: 2 },
  { color: "--ch-fatigue" },
  // Filled around zero because its sign is the whole message: positive is
  // fresh, negative is buried.
  { color: "--ch-form", kind: "area" },
];
const LOAD: ChartSeries[] = [{ color: "--ch-load", kind: "bars", width: 6 }];

/** Both charts span the same days, so a bar stands under its own day. */
const sameDays: NonNullable<ChartProps["options"]> = (o) => {
  const half = 43_200;
  o.scales!.x.range = (_u, min, max) => [min - half, max + half];
  return o;
};

/**
 * Fitness, fatigue and form, with each day's load under them.
 *
 * All three lines are in the same unit (load points), so a single scale is
 * correct: this is deliberately not a dual-axis chart.
 */
export function PmcChart({
  series,
  height = 240,
}: {
  series: TrainingLoadPoint[];
  height?: number;
}) {
  const { lines, load } = useMemo(() => {
    const x = series.map((p) => dayX(p.date));
    return {
      lines: [x, series.map((p) => p.fitness), series.map((p) => p.fatigue), series.map((p) => p.form)],
      load: [x, series.map((p) => (p.load > 0 ? p.load : null))],
    };
  }, [series]);

  if (series.length < 2) return <Empty>Not enough history yet</Empty>;

  const last = series[series.length - 1];
  const tooltip = (i: number): Tip | null => {
    const p = series[i];
    if (!p) return null;
    return {
      head: day(p.date),
      rows: [
        { label: "Fitness", value: p.fitness.toFixed(1), color: "--ch-fitness" },
        { label: "Fatigue", value: p.fatigue.toFixed(1), color: "--ch-fatigue" },
        { label: "Form", value: signed(p.form, 1), color: "--ch-form" },
        { label: "Load that day", value: p.load > 0 ? String(Math.round(p.load)) : "–" },
      ],
    };
  };

  return (
    <div>
      <div className="legend" style={{ marginBottom: 6 }}>
        <LegendItem color="--ch-fitness" label="Fitness">
          {Math.round(last.fitness)}
        </LegendItem>
        <LegendItem color="--ch-fatigue" label="Fatigue">
          {Math.round(last.fatigue)}
        </LegendItem>
        <LegendItem color="--ch-form" label="Form">
          {signed(last.form)}
        </LegendItem>
      </div>
      <Chart
        data={lines}
        series={LINES}
        height={height}
        label="Fitness, fatigue and form by day"
        xTime
        yLabel="load / day"
        syncKey="pmc"
        options={sameDays}
        tooltip={tooltip}
      />
      <Chart
        data={load}
        series={LOAD}
        height={70}
        label="Load by day"
        xTime
        hideXAxis
        yRange={fromZero}
        // The bars stand on zero, and half of its label would be cut off.
        yFormat={(v) => (v === 0 ? "" : String(v))}
        yLabel="load"
        syncKey="pmc"
        options={sameDays}
        tooltip={tooltip}
      />
    </div>
  );
}

/** "+12" or "−7". */
export function signed(value: number, places = 0): string {
  const text = Math.abs(value).toFixed(places);
  if (Number(text) === 0) return text;
  return `${value > 0 ? "+" : "−"}${text}`;
}

export function formLabel(form: number): { text: string; hint: string } {
  if (form > 15) return { text: "Fresh", hint: "Well rested. Fitness may be slipping if this lasts." };
  if (form > 5) return { text: "Ready", hint: "A good day for a hard effort." };
  if (form > -10) return { text: "Neutral", hint: "Load is balanced." };
  if (form > -30) return { text: "Building", hint: "Productive training stress." };
  return { text: "Overreaching", hint: "High fatigue. Plan some recovery." };
}
