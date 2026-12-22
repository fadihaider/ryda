"use client";

import Link from "next/link";
import { useMemo } from "react";
import type {
  SegmentEffort,
  SegmentResponse,
} from "@/app/api/segments/[id]/route";
import { Chart } from "@/components/charts/chart";
import { Card, Empty, Page, PageHeader, Tile, Tiles } from "@/components/ui";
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
  const timeData = useMemo(() => [x, best, time], [x, best, time]);
  const heartData = useMemo(() => [x, heartRate], [x, heartRate]);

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
        below
        title={segment.name}
        sub={
          <>
            {km(segment.distanceMeters, 2)} km · {segment.meanGrade.toFixed(1)}%
            {segment.city ? ` · ${segment.city}` : ""} <ClimbBadge category={segment.climbCategory} />
          </>
        }
      >
        {
          // Strava ids are numeric; anything else cannot be a page there.
          /^\d+$/.test(segment.id) ? (
            <a
              className="btn ghost"
              href={`https://www.strava.com/segments/${segment.id}`}
              target="_blank"
              rel="noreferrer"
              title="View this segment on Strava"
            >
              Strava ↗
            </a>
          ) : null
        }
      </PageHeader>

      <Tiles>
        <Tile label="Efforts" value={efforts.length} />
        <Tile label="Best" value={clock(fastest.elapsedSeconds)} sub={day(fastest.startedAtLocal)} />
        <Tile label="Last" value={clock(last.elapsedSeconds)} sub={day(last.startedAtLocal)} />
        <Tile
          label="Last 5 avg"
          value={clock(mean(lastFive.map((e) => e.elapsedSeconds)))}
          sub={lastFive.length < 5 ? `only ${lastFive.length} so far` : undefined}
        />
        <Tile label="Best speed" value={speed(fastest)} unit="km/h" />
        <Tile
          label="HR on best"
          value={fastest.meanHeartRate === null ? "–" : Math.round(fastest.meanHeartRate)}
          unit={fastest.meanHeartRate === null ? undefined : "bpm"}
        />
      </Tiles>

      <div className="grid g2">
        <Card title="Time" hint="dashed: best so far">
          {charted ? (
            <Chart
              data={timeData}
              height={200}
              xTime
              syncKey="seg"
              yLabel="elapsed"
              yFormat={clock}
              label="Elapsed time of each effort, with the best so far"
              series={[
                { color: "--text-secondary", dashed: true },
                { color: "--ch-speed", kind: "linked" },
              ]}
              tooltip={(i) => ({
                head: day(efforts[i].startedAtLocal),
                rows: [
                  { label: "Time", value: clock(time[i]), color: "--ch-speed" },
                  { label: "Best so far", value: clock(best[i]), color: "--text-secondary" },
                ],
              })}
            />
          ) : (
            <Empty>A chart needs at least two efforts.</Empty>
          )}
        </Card>
        <Card title="Mean heart rate">
          {!charted ? (
            <Empty>A chart needs at least two efforts.</Empty>
          ) : hasHeartRate ? (
            <Chart
              data={heartData}
              height={200}
              xTime
              syncKey="seg"
              yLabel="bpm"
              yFormat={bpm}
              yRange={heartRange}
              label="Mean heart rate of each effort"
              series={[{ color: "--ch-hr", kind: "linked", spanGaps: true }]}
              tooltip={(i) => ({
                head: day(efforts[i].startedAtLocal),
                rows: [
                  {
                    label: "Mean",
                    value: heartRate[i] === null ? "no data" : `${Math.round(heartRate[i])} bpm`,
                    color: "--ch-hr",
                  },
                ],
              })}
            />
          ) : (
            <Empty>No heart rate was recorded on these efforts.</Empty>
          )}
        </Card>
      </div>

      <Card flush>
        <div className="table-wrap">
          <table className="data">
            <thead>
              <tr>
                <th>Date</th>
                <th>Ride</th>
                <th className="num">Time</th>
                <th className="num">Gap</th>
                <th className="num">Speed</th>
                <th className="num">Heart rate</th>
              </tr>
            </thead>
            <tbody>
              {fastestFirst.map((e) => {
                const gap = e.elapsedSeconds - fastest.elapsedSeconds;
                return (
                  <tr key={e.id} className={gap === 0 ? "sel" : ""}>
                    <td className="muted">
                      {day(e.startedAtLocal)} {e.startedAtLocal.slice(11, 16)}
                    </td>
                    <td className="name">
                      {e.rideId ? (
                        <Link href={{ pathname: "/ride", query: { id: e.rideId } }}>{e.rideName ?? "Ride"}</Link>
                      ) : (
                        <span className="faint">Not stored</span>
                      )}
                    </td>
                    <td className="num">{clock(e.elapsedSeconds)}</td>
                    <td className="num">{gap === 0 ? <span className="pill accent">Best</span> : `+${clock(gap)}`}</td>
                    <td className="num">{speed(e)} km/h</td>
                    <td className="num">{e.meanHeartRate === null ? "–" : `${Math.round(e.meanHeartRate)} bpm`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Card>
    </Page>
  );
}
