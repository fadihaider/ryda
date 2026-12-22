"use client";

import Link from "next/link";
import { useMemo } from "react";
import type {
  SegmentEffort,
  SegmentResponse,
} from "@/app/api/segments/[id]/route";
import { Plot, type PlotSeries } from "@/components/charts/plot";
import { Key, Page, PageHeader, Panel, Stat, Stats } from "@/components/ui";
import { clock, day, km, kmh } from "@/lib/format";
import { ClimbBadge, Fallback, useRemote } from "./remote";

const bpm = (value: number) => String(Math.round(value));

/** The rider's wall clock as epoch seconds, so the axis shows it unshifted. */
const wallClock = (local: string) => Date.parse(local.slice(0, 19)) / 1000;

/** At least ten beats either side of the data, so near-equal readings do not share a tick label. */
const heartRange = (min: number, max: number): [number, number] => {
  const half = Math.max((max - min) / 2, 5);
  return [(min + max) / 2 - half, (min + max) / 2 + half];
};

const runningMin = (values: number[]) => {
  const out: number[] = [];
  for (const v of values) out.push(Math.min(v, out.at(-1) ?? v));
  return out;
};

const mean = (values: number[]) =>
  values.reduce((a, b) => a + b, 0) / values.length;

export function SegmentView({ id }: { id: string }) {
  const [result, retry] = useRemote<SegmentResponse>(
    `/api/segments/${encodeURIComponent(id)}`,
  );
  if (result.state !== "ok") {
    return (
      <Page>
        <Fallback state={result.state} retry={retry} />
      </Page>
    );
  }
  return <Loaded segment={result.data} />;
}

function Loaded({ segment }: { segment: SegmentResponse }) {
  const { efforts } = segment;

  const { x, time, best, heartRate } = useMemo(() => {
    const time = efforts.map((e) => e.elapsedSeconds);
    return {
      x: efforts.map((e) => wallClock(e.startedAtLocal)),
      time,
      best: runningMin(time),
      heartRate: efforts.map((e) => e.meanHeartRate),
    };
  }, [efforts]);
  const timeSeries = useMemo<PlotSeries[]>(
    () => [
      { color: "--ink-secondary", kind: "line", values: best },
      { color: "--ch-wbal", kind: "points", values: time },
    ],
    [best, time],
  );
  const heartSeries = useMemo<PlotSeries[]>(
    () => [{ color: "--ch-hr", kind: "points", values: heartRate }],
    [heartRate],
  );

  const fastestFirst = useMemo(
    () => [...efforts].sort((a, b) => a.elapsedSeconds - b.elapsedSeconds),
    [efforts],
  );
  const fastest = fastestFirst[0];
  const last = efforts[efforts.length - 1];
  const lastFive = efforts.slice(-5);
  const hasHeartRate = heartRate.some((h) => h !== null);
  const charted = efforts.length > 1;
  const speed = (e: SegmentEffort) =>
    kmh(segment.distanceMeters, e.elapsedSeconds);

  return (
    <Page>
      <PageHeader
        title={segment.name}
        aside={
          // Strava ids are numeric; anything else cannot be a page there.
          /^\d+$/.test(segment.id) ? (
            <a
              href={`https://www.strava.com/segments/${segment.id}`}
              target="_blank"
              rel="noreferrer"
              className="rounded-md border border-hairline bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-3"
            >
              View on Strava <span aria-hidden>↗</span>
            </a>
          ) : null
        }
      >
        {km(segment.distanceMeters, 2)} km · {segment.meanGrade.toFixed(1)}%
        {segment.city ? ` · ${segment.city}` : ""}{" "}
        <ClimbBadge category={segment.climbCategory} />
      </PageHeader>

      <Stats className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6">
        <Stat label="Efforts" value={efforts.length} />
        <Stat
          label="Best"
          value={clock(fastest.elapsedSeconds)}
          hint={day(fastest.startedAtLocal)}
        />
        <Stat
          label="Last"
          value={clock(last.elapsedSeconds)}
          hint={day(last.startedAtLocal)}
        />
        <Stat
          label="Mean of last five"
          value={clock(mean(lastFive.map((e) => e.elapsedSeconds)))}
          hint={
            lastFive.length < 5 ? `only ${lastFive.length} so far` : undefined
          }
        />
        <Stat label="Speed on best" value={speed(fastest)} unit="km/h" />
        <Stat
          label="Heart rate on best"
          value={
            fastest.meanHeartRate === null
              ? "—"
              : Math.round(fastest.meanHeartRate)
          }
          unit={fastest.meanHeartRate === null ? undefined : "bpm"}
        />
      </Stats>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Time per effort">
          {charted ? (
            <Plot
              x={x}
              series={timeSeries}
              format={clock}
              label="Elapsed time of each effort, with the best so far"
              readout={(i) => (
                <>
                  <span className="text-[12px] text-ink-muted">
                    {day(efforts[i].startedAtLocal)}
                  </span>
                  <Key color="--ch-wbal" label="Time">
                    {clock(time[i])}
                  </Key>
                  <Key color="--ink-secondary" label="Best so far">
                    {clock(best[i])}
                  </Key>
                </>
              )}
            />
          ) : (
            <p className="px-4 py-6 text-[13px] text-ink-muted">
              A chart needs at least two efforts.
            </p>
          )}
        </Panel>
        <Panel title="Mean heart rate">
          {!charted ? (
            <p className="px-4 py-6 text-[13px] text-ink-muted">
              A chart needs at least two efforts.
            </p>
          ) : hasHeartRate ? (
            <Plot
              x={x}
              series={heartSeries}
              format={bpm}
              yRange={heartRange}
              label="Mean heart rate of each effort"
              readout={(i) => (
                <>
                  <span className="text-[12px] text-ink-muted">
                    {day(efforts[i].startedAtLocal)}
                  </span>
                  <Key color="--ch-hr" label="Mean">
                    {heartRate[i] === null
                      ? "no data"
                      : `${Math.round(heartRate[i])} bpm`}
                  </Key>
                </>
              )}
            />
          ) : (
            <p className="px-4 py-6 text-[13px] text-ink-muted">
              No heart rate was recorded on these efforts.
            </p>
          )}
        </Panel>
      </div>

      <div className="mt-5">
        <Panel title="Efforts, fastest first">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-[13px]">
              <thead>
                <tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2 font-medium">Date</th>
                  <th className="px-3 py-2 text-right font-medium">Time</th>
                  <th className="px-3 py-2 text-right font-medium">Gap</th>
                  <th className="px-3 py-2 text-right font-medium">Speed</th>
                  <th className="px-3 py-2 text-right font-medium">
                    Heart rate
                  </th>
                  <th className="px-4 py-2 font-medium">Ride</th>
                </tr>
              </thead>
              <tbody>
                {fastestFirst.map((e) => {
                  const gap = e.elapsedSeconds - fastest.elapsedSeconds;
                  return (
                    <tr key={e.id} className="border-t border-hairline">
                      <td className="px-4 py-2.5 text-ink">
                        {day(e.startedAtLocal)}{" "}
                        <span className="text-ink-muted">
                          {e.startedAtLocal.slice(11, 16)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink">
                        {clock(e.elapsedSeconds)}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                        {gap === 0 ? "Best" : `+${clock(gap)}`}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                        {speed(e)} km/h
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                        {e.meanHeartRate === null
                          ? "—"
                          : `${Math.round(e.meanHeartRate)} bpm`}
                      </td>
                      <td className="max-w-[240px] truncate px-4 py-2.5">
                        {e.rideId ? (
                          <Link
                            href={{
                              pathname: "/ride",
                              query: { id: e.rideId },
                            }}
                            className="text-ink hover:underline"
                          >
                            {e.rideName ?? "Ride"}
                          </Link>
                        ) : (
                          <span className="text-ink-muted">Not stored</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
