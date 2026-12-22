"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Chart, dayX } from "@/components/charts/chart";
import { LinesMapLoader } from "@/components/map/lines-map-loader";
import type { MapLine } from "@/components/map/lines-map";
import { Card, Empty, Page, PageHeader, Tile, Tiles, UpdatingNote } from "@/components/ui";
import { decodePolyline } from "@/lib/analysis/track";
import { clock, day, km, kmh } from "@/lib/format";
import { useLibrary, type Updating } from "@/lib/store/library";
import { getStreams, type RideSummary } from "@/lib/store/rides";
import { average, fastest, findRoutes, type Route } from "./groups";
import { timeGap, type TimeGap } from "./gap";
import { GapChart } from "./gap-chart";

export function RouteView({ id }: { id: string }) {
  const { rides, updating } = useLibrary();
  const route = useMemo(
    () => (rides ? findRoutes(rides).find((r) => r.rides.some((x) => x.id === id)) : undefined),
    [rides, id],
  );

  if (rides === null || !route) {
    return (
      <Page>
        <UpdatingNote updating={updating} />
        <Empty>
          {rides === null ? (
            "Loading your rides…"
          ) : (
            <>
              That route is not in this browser&apos;s library.{" "}
              <Link href="/routes" className="link">
                All routes
              </Link>
            </>
          )}
        </Empty>
      </Page>
    );
  }
  return <RouteBody route={route} updating={updating} />;
}

function RouteBody({ route, updating }: { route: Route; updating: Updating | null }) {
  const { rides } = route;
  const best = fastest(route);
  const latest = rides[rides.length - 1];
  const distance = average(route, "distanceMeters");

  const lines = useMemo<MapLine[]>(
    () => rides.map((r) => ({ id: r.id, points: decodePolyline(r.details!.track!), opacity: 0.4 })),
    [rides],
  );
  const data = useMemo(
    () => [rides.map((r) => dayX(r.localDate)), rides.map((r) => r.movingSeconds / 60)],
    [rides],
  );

  return (
    <Page>
      <PageHeader
        below
        title={route.name}
        sub={`${rides.length} rides · ${km(distance)} km · ${Math.round(average(route, "elevationGainMeters")).toLocaleString("en-GB")} m`}
      >
        <Link href="/routes" className="btn ghost">
          All routes
        </Link>
      </PageHeader>
      <UpdatingNote updating={updating} />

      <Tiles>
        <Tile label="Ridden" value={rides.length} unit="times" />
        <Tile label="Distance" value={km(distance)} unit="km" />
        <Tile label="Best time" value={clock(best.movingSeconds)} sub={day(best.localDate)} />
        <Tile label="Latest" value={clock(latest.movingSeconds)} sub={day(latest.localDate)} />
      </Tiles>

      <div className="grid g-main">
        <Card title="Moving time by attempt" hint="lower is faster, stops left out">
          <Chart
            data={data}
            height={262}
            xTime
            yLabel="minutes"
            label="Moving time of each attempt, by date"
            series={[{ color: "--ch-speed", kind: "linked" }]}
            yFormat={(v) => String(+v.toFixed(1))}
            tooltip={(i) => ({
              head: day(rides[i].localDate),
              rows: [
                { label: "Moving time", value: clock(rides[i].movingSeconds), color: "--ch-speed" },
                { label: "Speed", value: `${kmh(rides[i].distanceMeters, rides[i].movingSeconds)} km/h` },
              ],
            })}
          />
        </Card>
        <section className="card" style={{ padding: 8 }}>
          <div className="map" style={{ height: 300 }}>
            <LinesMapLoader lines={lines} label="Map of every attempt on this route" />
          </div>
        </section>
      </div>

      <Card title="Attempts" hint="~ marks power estimated from speed and gradient; heart rate is measured">
        <AttemptsTable rides={rides} best={best} />
      </Card>

      <Compare rides={rides} best={best} />
    </Page>
  );
}

function AttemptsTable({ rides, best }: { rides: RideSummary[]; best: RideSummary }) {
  return (
    // Its own scroll, so comparing two stays in reach under a long history.
    <div className="table-wrap" style={{ maxHeight: 330 }}>
      <table className="data">
        <thead>
          <tr>
            <th>Ride</th>
            <th className="num">Moving time</th>
            <th className="num">Speed</th>
            <th className="num">Heart rate</th>
            <th className="num">Power</th>
            <th className="num">Load</th>
          </tr>
        </thead>
        <tbody>
          {[...rides].reverse().map((r) => (
            <tr key={r.id} className={r.id === best.id ? "sel" : ""}>
              <td className="name">
                <Link href={{ pathname: "/ride", query: { id: r.id } }}>{day(r.localDate)}</Link>{" "}
                {r.id === best.id ? <span className="pill accent">Best</span> : null}
              </td>
              <td className="num">{clock(r.movingSeconds)}</td>
              <td className="num">{kmh(r.distanceMeters, r.movingSeconds)} km/h</td>
              <td className="num">{heartRate(r)}</td>
              <td className="num">{power(r)}</td>
              <td className="num">{Math.round(r.load)}</td>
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

  const select = (which: "a" | "b", current: RideSummary) => (
    <span className="row" style={{ gap: 6 }}>
      {which.toUpperCase()}
      <select
        aria-label={`Attempt ${which.toUpperCase()}`}
        value={current.id}
        onChange={(e) => setPicked((p) => ({ ...p, [which]: e.target.value }))}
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
    <Card
      title="Compare two attempts"
      aside={
        <span className="legend">
          {select("a", a)}
          {select("b", b)}
        </span>
      }
      note="Differences are A minus B. Stops are left out of the gap, which is measured over the shorter of the two rides."
    >
      {a.id === b.id ? (
        <Empty>Choose two different attempts.</Empty>
      ) : (
        <>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>
                    <span className="sr-only">Measure</span>
                  </th>
                  <th className="num">A</th>
                  <th className="num">B</th>
                  <th className="num">A minus B</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(([label, left, right, diff]) => (
                  <tr key={label}>
                    <td className="muted">{label}</td>
                    <td className="num">{left}</td>
                    <td className="num">{right}</td>
                    <td className="num muted">{diff}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ marginTop: 14 }}>
            <GapSection key={`${a.id}/${b.id}`} a={a.id} b={b.id} />
          </div>
        </>
      )}
    </Card>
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

  if (gap === undefined) return <Empty>Loading samples…</Empty>;
  if (gap === null) return <Empty>These rides have no stored samples to compare.</Empty>;
  return <GapChart gap={gap} />;
}
