"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Plot, dayX, type PlotSeries } from "@/components/charts/plot";
import { LinesMapLoader } from "@/components/map/lines-map-loader";
import type { MapLine } from "@/components/map/lines-map";
import { Key, Page, PageHeader, Panel, Stat, Stats, UpdatingNote } from "@/components/ui";
import { decodePolyline } from "@/lib/analysis/track";
import { clock, day, km, kmh } from "@/lib/format";
import { useLibrary, type Updating } from "@/lib/store/library";
import { getStreams, type RideSummary } from "@/lib/store/rides";
import { fastest, findRoutes, type Route } from "./groups";
import { timeGap, type TimeGap } from "./gap";
import { GapChart } from "./gap-chart";

export function RouteView({ id }: { id: string }) {
  const { rides, updating } = useLibrary();
  const route = useMemo(
    () => (rides ? findRoutes(rides).find((r) => r.rides.some((x) => x.id === id)) : undefined),
    [rides, id],
  );

  if (rides === null) {
    return (
      <Page>
        <UpdatingNote updating={updating} />
        <p className="text-[13px] text-ink-muted">Loading your rides…</p>
      </Page>
    );
  }
  if (!route) {
    return (
      <Page>
        <UpdatingNote updating={updating} />
        <p className="text-[13px] text-ink-muted">That route is not in this browser&apos;s library.</p>
        <Link
          href="/routes"
          className="mt-3 inline-block text-[13px] text-ink-secondary underline underline-offset-4 hover:text-ink"
        >
          All routes
        </Link>
      </Page>
    );
  }
  return <RouteBody route={route} updating={updating} />;
}

function RouteBody({ route, updating }: { route: Route; updating: Updating | null }) {
  const { rides } = route;
  const best = fastest(route);
  const latest = rides[rides.length - 1];
  const distance = rides.reduce((sum, r) => sum + r.distanceMeters, 0) / rides.length;

  const lines = useMemo<MapLine[]>(
    () =>
      rides.map((r) => ({
        id: r.id,
        points: decodePolyline(r.details!.track!),
        color: "--ch-wbal",
        width: 3,
        opacity: 0.4,
      })),
    [rides],
  );
  const x = useMemo(() => rides.map((r) => dayX(r.localDate)), [rides]);
  const series = useMemo<PlotSeries[]>(() => {
    const values = rides.map((r) => r.movingSeconds);
    return [
      { color: "--ch-wbal", kind: "line", values },
      { color: "--ch-wbal", kind: "points", values },
    ];
  }, [rides]);

  return (
    <Page>
      <PageHeader
        title={route.name}
        aside={
          <Link href="/routes" className="text-[13px] text-ink-secondary underline underline-offset-4 hover:text-ink">
            All routes
          </Link>
        }
      />
      <UpdatingNote updating={updating} />

      <Stats className="grid-cols-2 sm:grid-cols-4">
        <Stat label="Ridden" value={rides.length} unit="times" />
        <Stat label="Distance" value={km(distance)} unit="km" />
        <Stat label="Best moving time" value={clock(best.movingSeconds)} hint={day(best.localDate)} />
        <Stat label="Latest" value={clock(latest.movingSeconds)} hint={day(latest.localDate)} />
      </Stats>

      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Panel title="Where the attempts went" note="Lines overlap where the rides took the same road.">
          <div className="h-[266px]">
            <LinesMapLoader lines={lines} label="Map of every attempt on this route" />
          </div>
        </Panel>
        <Panel title="Moving time by attempt" note="Lower is faster. Stops are left out.">
          <Plot
            x={x}
            series={series}
            format={clock}
            label="Moving time of each attempt, by date"
            readout={(i) => (
              <>
                <Key label={day(rides[i].localDate)} />
                <Key color="--ch-wbal" label="Moving time">
                  {clock(rides[i].movingSeconds)}
                </Key>
                <Key label="Speed">{`${kmh(rides[i].distanceMeters, rides[i].movingSeconds)} km/h`}</Key>
              </>
            )}
          />
        </Panel>
      </div>

      <div className="mt-5">
        <Panel
          title="Attempts"
          note="~ marks power estimated from speed and gradient. Heart rate is measured."
        >
          <AttemptsTable rides={rides} />
        </Panel>
      </div>

      <div className="mt-5">
        <Compare rides={rides} best={best} />
      </div>
    </Page>
  );
}

function AttemptsTable({ rides }: { rides: RideSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[560px] border-collapse text-[13px]">
        <thead>
          <tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
            <th className="px-4 py-2 font-medium">Ride</th>
            <th className="px-3 py-2 text-right font-medium">Moving time</th>
            <th className="px-3 py-2 text-right font-medium">Speed</th>
            <th className="px-3 py-2 text-right font-medium">Heart rate</th>
            <th className="px-3 py-2 text-right font-medium">Power</th>
            <th className="px-4 py-2 text-right font-medium">Load</th>
          </tr>
        </thead>
        <tbody>
          {[...rides].reverse().map((r) => (
            <tr key={r.id} className="border-t border-hairline">
              <td className="px-4 py-2.5">
                <Link
                  href={{ pathname: "/ride", query: { id: r.id } }}
                  className="text-ink hover:underline"
                >
                  {day(r.localDate)}
                </Link>
              </td>
              <td className="px-3 py-2.5 text-right text-ink">{clock(r.movingSeconds)}</td>
              <td className="px-3 py-2.5 text-right text-ink-secondary">
                {kmh(r.distanceMeters, r.movingSeconds)} km/h
              </td>
              <td className="px-3 py-2.5 text-right text-ink-secondary">{heartRate(r)}</td>
              <td className="px-3 py-2.5 text-right text-ink-secondary">{power(r)}</td>
              <td className="px-4 py-2.5 text-right text-ink-secondary">{Math.round(r.load)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const heartRate = (r: RideSummary) => (r.meanHeartRate ? `${Math.round(r.meanHeartRate)} bpm` : "—");
const power = (r: RideSummary) => `${r.hasMeasuredPower ? "" : "~"}${Math.round(r.meanPower)} W`;
const speed = (r: RideSummary) => (r.distanceMeters / r.movingSeconds) * 3.6;

/** "+1.2", "-3", or "0" once rounded. */
function signed(value: number, places = 0): string {
  const v = Number(value.toFixed(places));
  return `${v > 0 ? "+" : ""}${v.toFixed(places)}`;
}

const attemptLabel = (r: RideSummary) => `${day(r.localDate)} · ${clock(r.movingSeconds)}`;

function Compare({ rides, best }: { rides: RideSummary[]; best: RideSummary }) {
  const [picked, setPicked] = useState<{ a?: string; b?: string }>({});
  // Latest against fastest, or against the latest other one when they are the same ride.
  const a = rides.find((r) => r.id === picked.a) ?? rides[rides.length - 1];
  const b =
    rides.find((r) => r.id === picked.b) ??
    [best, ...[...rides].reverse()].find((r) => r.id !== a.id)!;

  const select = (which: "a" | "b", token: string, current: RideSummary) => (
    <span className="flex items-center gap-1.5">
      <Key color={token} label={which.toUpperCase()} />
      <select
        aria-label={`Attempt ${which.toUpperCase()}`}
        value={current.id}
        onChange={(e) => setPicked((p) => ({ ...p, [which]: e.target.value }))}
        className="rounded-md border border-hairline bg-surface-2 px-2 py-1 text-[12px] text-ink"
      >
        {[...rides].reverse().map((r) => (
          <option key={r.id} value={r.id}>
            {attemptLabel(r)}
          </option>
        ))}
      </select>
    </span>
  );

  const slower = a.movingSeconds - b.movingSeconds;
  const rows: [string, string, string, string][] = [
    [
      "Moving time",
      clock(a.movingSeconds),
      clock(b.movingSeconds),
      `${slower > 0 ? "+" : slower < 0 ? "-" : ""}${clock(Math.abs(slower))}`,
    ],
    ["Speed", `${speed(a).toFixed(1)} km/h`, `${speed(b).toFixed(1)} km/h`, `${signed(speed(a) - speed(b), 1)} km/h`],
    [
      "Heart rate",
      heartRate(a),
      heartRate(b),
      a.meanHeartRate && b.meanHeartRate ? `${signed(a.meanHeartRate - b.meanHeartRate)} bpm` : "—",
    ],
    ["Power", power(a), power(b), `${signed(a.meanPower - b.meanPower)} W`],
    ["Load", String(Math.round(a.load)), String(Math.round(b.load)), signed(a.load - b.load)],
  ];

  return (
    <Panel
      title="Compare two attempts"
      aside={
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          {select("a", "--ride-1", a)}
          {select("b", "--ride-2", b)}
        </div>
      }
      note="Differences are A minus B. Stops are left out of the gap, which is measured over the shorter of the two rides."
    >
      {a.id === b.id ? (
        <p className="px-4 py-4 text-[13px] text-ink-muted">Choose two different attempts.</p>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-[13px]">
              <thead>
                <tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2 font-medium">
                    <span className="sr-only">Measure</span>
                  </th>
                  <th className="px-3 py-2 text-right font-medium">A</th>
                  <th className="px-3 py-2 text-right font-medium">B</th>
                  <th className="px-4 py-2 text-right font-medium">A minus B</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, left, right, diff]) => (
                  <tr key={label} className="border-t border-hairline">
                    <td className="px-4 py-2.5 text-ink-secondary">{label}</td>
                    <td className="px-3 py-2.5 text-right text-ink">{left}</td>
                    <td className="px-3 py-2.5 text-right text-ink">{right}</td>
                    <td className="px-4 py-2.5 text-right text-ink-secondary">{diff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-hairline">
            <h3 className="px-4 pt-3 text-[12px] font-medium text-ink-secondary">Time gap over distance</h3>
            <GapSection key={`${a.id}/${b.id}`} a={a.id} b={b.id} />
          </div>
        </>
      )}
    </Panel>
  );
}

function GapSection({ a, b }: { a: string; b: string }) {
  // Undefined while the samples load, null when there is nothing to compare.
  const [gap, setGap] = useState<TimeGap | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    Promise.all([getStreams(a), getStreams(b)]).then(
      ([sa, sb]) => live && setGap(sa && sb ? timeGap(sa.streams, sb.streams) : null),
      () => live && setGap(null),
    );
    return () => {
      live = false;
    };
  }, [a, b]);

  if (gap === undefined) return <p className="px-4 py-4 text-[13px] text-ink-muted">Loading samples…</p>;
  if (gap === null) {
    return <p className="px-4 py-4 text-[13px] text-ink-muted">These rides have no stored samples to compare.</p>;
  }
  return <GapChart gap={gap} />;
}
