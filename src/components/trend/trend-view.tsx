"use client";

import { useMemo, useState } from "react";
import { Page, PageHeader, Panel, Segmented, Stat, Stats, UpdatingNote } from "@/components/ui";
import {
  computeTrainingLoad,
  consistency,
  rampRate,
  type DatedLoad,
} from "@/lib/analysis/training-load";
import { useLibrary } from "@/lib/store/library";
import { EfficiencyChart } from "./efficiency-chart";
import { FastestDistances, PeakHeartRate } from "./records";
import { TrendChart } from "./trend-chart";
import { addDays, weeklyTotals } from "./weekly";
import { WeeklyVolume, WeeklyZones } from "./weekly-charts";

const RANGES = [
  { value: "90", label: "90 days", days: 90 },
  { value: "180", label: "6 months", days: 180 },
  { value: "365", label: "1 year", days: 365 },
  { value: "all", label: "All", days: 0 },
];

export function TrendView() {
  const { rides, updating } = useLibrary();
  const [rangeId, setRangeId] = useState("180");
  const range = RANGES.find((r) => r.value === rangeId)!;
  const to = today();
  // First day of the window, or null for everything.
  const from = range.days === 0 ? null : addDays(to, 1 - range.days);

  const series = useMemo(() => {
    if (!rides || rides.length === 0) return [];
    const entries: DatedLoad[] = rides.map((r) => ({ date: r.localDate, load: r.load }));

    // Always build the curve from the first ride, then window the view. Starting
    // the calculation at the window edge would restart fitness from zero and
    // show a fake ramp.
    const full = computeTrainingLoad(entries, { to });
    return range.days === 0 ? full : full.slice(-range.days);
  }, [rides, range, to]);

  const weeks = useMemo(() => weeklyTotals(rides ?? [], from, to), [rides, from, to]);

  if (rides === null) {
    return (
      <Page>
        <PageHeader title="Trend" />
        <p className="text-[13px] text-ink-muted">Loading your rides…</p>
      </Page>
    );
  }

  if (rides.length === 0) {
    return (
      <Page>
        <PageHeader title="Trend" />
        <p className="max-w-prose text-[13px] leading-relaxed text-ink-secondary">
          No rides saved yet. Import some from the library and this becomes a picture
          of whether you are getting fitter: fitness rising, fatigue spiking after hard
          weeks, form going positive when you back off.
        </p>
      </Page>
    );
  }

  const latest = series[series.length - 1];
  const ramp = rampRate(series);
  const active = consistency(series, 28);
  const form = Math.round(latest?.form ?? 0);

  return (
    <Page>
      <PageHeader
        title="Trend"
        aside={
          <Segmented label="Period" options={RANGES} value={rangeId} onChange={setRangeId} />
        }
      >
        {rides.length} ride{rides.length === 1 ? "" : "s"}. Fitness is a 42-day average of
        load, fatigue a 7-day one.
      </PageHeader>
      <UpdatingNote updating={updating} />

      <Stats className="grid-cols-2 sm:grid-cols-4">
        <Stat label="Fitness" value={Math.round(latest?.fitness ?? 0)} hint="42-day load" />
        <Stat label="Fatigue" value={Math.round(latest?.fatigue ?? 0)} hint="7-day load" />
        <Stat label="Form" value={form > 0 ? `+${form}` : form} hint={formHint(latest?.form ?? 0)} />
        <Stat
          label="Ramp"
          value={`${ramp > 0 ? "+" : ""}${Math.round(ramp * 10) / 10}`}
          hint={ramp > 8 ? "rising fast, watch for injury" : ramp > 0 ? "building" : "easing off"}
        />
      </Stats>

      <div className="mt-5 space-y-5">
        <Panel
          title="Fitness, fatigue and form"
          note={`${Math.round(active * 100)}% of the last 28 days had a ride on them. Form is read before the day's ride is counted: today's effort has made you tired but not yet fitter, and reading it the other way makes every hard day look like a taper.`}
        >
          <TrendChart series={series} />
        </Panel>
        <WeeklyVolume weeks={weeks} />
        <WeeklyZones weeks={weeks} />
        <EfficiencyChart rides={rides} from={from} />
        <PeakHeartRate rides={rides} since={addDays(to, -90)} />
        <FastestDistances rides={rides} since={addDays(to, -90)} />
      </div>
    </Page>
  );
}

function formHint(form: number): string {
  if (form > 15) return "fresh, ready to race";
  if (form > 0) return "rested";
  if (form > -20) return "training productively";
  return "deep in it";
}

function today(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}
