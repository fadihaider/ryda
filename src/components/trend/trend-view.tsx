"use client";

import { useMemo, useState } from "react";
import { Card, Empty, Page, PageHeader, Segmented, UpdatingNote } from "@/components/ui";
import { computeTrainingLoad, consistency, rampRate, type DatedLoad } from "@/lib/analysis/training-load";
import { today } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import { EfficiencyChart } from "./efficiency-chart";
import { formLabel, PmcChart, signed } from "./pmc-chart";
import { FastestDistances, PeakHeartRate } from "./records";
import { addDays, weeklyTotals } from "./weekly";
import { WeeklyVolume, WeeklyZones } from "./weekly-charts";

const RANGES = [
  { value: "90", label: "3m", days: 90 },
  { value: "180", label: "6m", days: 180 },
  { value: "365", label: "1y", days: 365 },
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
        <PageHeader title="Fitness" />
        <Empty>Loading your rides…</Empty>
      </Page>
    );
  }

  if (rides.length === 0) {
    return (
      <Page>
        <PageHeader title="Fitness" />
        <Card>
          <Empty>
            No rides saved yet. Import some and this becomes a picture of whether you are
            getting fitter: fitness rising, fatigue spiking after hard weeks, form going
            positive when you back off.
          </Empty>
        </Card>
      </Page>
    );
  }

  const latest = series[series.length - 1];
  const ramp = rampRate(series);
  const active = consistency(series, 28);
  const form = formLabel(latest?.form ?? 0);

  return (
    <Page>
      <PageHeader title="Fitness" sub={`${rides.length} ride${rides.length === 1 ? "" : "s"}, training load, efficiency and records`}>
        <Segmented label="Period" options={RANGES} value={rangeId} onChange={setRangeId} />
      </PageHeader>
      <UpdatingNote updating={updating} />

      <Card
        title="Fitness · fatigue · form"
        hint={`${form.text}: ${form.hint} Ramp ${signed(Math.round(ramp * 10) / 10, 1)} a week${ramp > 8 ? ", rising fast" : ""}.`}
        note={`${Math.round(active * 100)}% of the last 28 days had a ride on them. Fitness is a 42-day average of load, fatigue a 7-day one. Form is read before the day's ride is counted: today's effort has made you tired but not yet fitter, and reading it the other way makes every hard day look like a taper.`}
      >
        <PmcChart series={series} height={260} />
      </Card>

      <div className="grid g2">
        <WeeklyVolume weeks={weeks} />
        <WeeklyZones weeks={weeks} />
      </div>

      <EfficiencyChart rides={rides} from={from} />

      <div className="grid g2">
        <PeakHeartRate rides={rides} since={addDays(to, -90)} />
        <FastestDistances rides={rides} since={addDays(to, -90)} />
      </div>
    </Page>
  );
}
