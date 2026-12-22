"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { formLabel, PmcChart, signed } from "@/components/trend/pmc-chart";
import { addDays, dayNumber, weeklyTotals } from "@/components/trend/weekly";
import {
  Card,
  Load,
  Page,
  PageHeader,
  Segmented,
  Tile,
  Tiles,
  UpdatingNote,
  ZoneBars,
  ZoneStrip,
} from "@/components/ui";
import { computeTrainingLoad } from "@/lib/analysis/training-load";
import { HEART_RATE_ZONES, zoneSlices } from "@/lib/analysis/zones";
import { clock, hours, km, relativeDay, today } from "@/lib/format";
import { rideKind } from "@/lib/ingest/sport";
import { loadSettings } from "@/lib/rider-settings";
import type { Updating } from "@/lib/store/library";
import type { RideSummary } from "@/lib/store/rides";

const RANGES = [
  { value: "42", label: "6w" },
  { value: "120", label: "4m" },
  { value: "365", label: "1y" },
  { value: "all", label: "All" },
];

const RECENT = 10;

/** The week, the season and the latest rides on one screen. */
export function Dashboard({
  rides,
  updating,
}: {
  rides: RideSummary[];
  updating: Updating | null;
}) {
  const [range, setRange] = useState("120");
  const to = today();
  // Only drawn once the rides are read, so always in the browser.
  const { lthr, maxHr } = loadSettings();

  const series = useMemo(
    () => computeTrainingLoad(rides.map((r) => ({ date: r.localDate, load: r.load })), { to }),
    [rides, to],
  );
  const shown = useMemo(
    () => (range === "all" ? series : series.slice(-Number(range))),
    [series, range],
  );
  const weeks = useMemo(() => weeklyTotals(rides, addDays(to, -21), to), [rides, to]);
  const recent = useMemo(
    () => [...rides].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1)).slice(0, RECENT),
    [rides],
  );

  const now = series.at(-1);
  const form = formLabel(now?.form ?? 0);
  const [previous, week] = weeks.slice(-2);
  const zoneSeconds = HEART_RATE_ZONES.map((_, i) =>
    weeks.reduce((sum, w) => sum + w.zoneSeconds[i], 0),
  );

  return (
    <Page>
      <PageHeader title="Dashboard" sub={rideCount(rides.length)} />
      <UpdatingNote updating={updating} />

      <Tiles>
        <Tile label="Fitness" value={Math.round(now?.fitness ?? 0)} sub="42-day load" />
        <Tile label="Fatigue" value={Math.round(now?.fatigue ?? 0)} sub="7-day load" />
        <Tile label="Form" value={signed(now?.form ?? 0)} sub={form.text} title={form.hint} />
        <Tile
          label="This week"
          value={km(week.distanceMeters, 0)}
          unit="km"
          sub={
            previous.distanceMeters > 0
              ? `${signed((week.distanceMeters / previous.distanceMeters - 1) * 100)}% vs last wk`
              : rideCount(week.rides)
          }
        />
        <Tile
          label="Time"
          value={hours(week.movingSeconds)}
          sub={`${Math.round(week.elevationGainMeters).toLocaleString("en-GB")} m climbed`}
        />
        <Tile
          label="Week load"
          value={Math.round(week.load)}
          sub={`last week ${Math.round(previous.load)}`}
        />
        <Tile
          label="Threshold HR"
          value={lthr || "–"}
          unit={lthr ? "bpm" : undefined}
          sub={lthr ? (maxHr ? `max ${maxHr}` : "no max set") : "not set"}
          title="Change it in Settings"
        />
      </Tiles>

      <div className="grid g-main">
        <Card
          title="Fitness · fatigue · form"
          aside={<Segmented label="Period" options={RANGES} value={range} onChange={setRange} />}
        >
          <PmcChart series={shown} />
        </Card>
        <div className="stack">
          <Card title="Time in HR zones" hint="last 4 weeks" note={lthr ? polarisation(zoneSeconds) : undefined}>
            {lthr ? (
              <ZoneBars slices={zoneSlices(zoneSeconds, lthr, HEART_RATE_ZONES, "bpm")} />
            ) : (
              <div className="faint">
                Set your threshold heart rate in{" "}
                <Link className="link" href="/account">
                  Settings
                </Link>{" "}
                to see these.
              </div>
            )}
          </Card>
          <Card title={`Week ${isoWeek(week.week)}`}>
            <dl className="kv">
              <dt>Rides</dt>
              <dd>{week.rides}</dd>
              <dt>Distance</dt>
              <dd>{km(week.distanceMeters)} km</dd>
              <dt>Moving time</dt>
              <dd>{hours(week.movingSeconds)}</dd>
              <dt>Climbing</dt>
              <dd>{Math.round(week.elevationGainMeters).toLocaleString("en-GB")} m</dd>
            </dl>
          </Card>
        </div>
      </div>

      <Card
        title="Recent rides"
        aside={
          <Link href="/library" className="btn ghost small">
            All rides →
          </Link>
        }
        note={
          recent.some((r) => r.loadSource === "power" && !r.hasMeasuredPower)
            ? "~ load from estimated power, not heart rate"
            : undefined
        }
      >
        <RecentRides rides={recent} today={to} />
      </Card>
    </Page>
  );
}

function RecentRides({ rides, today }: { rides: RideSummary[]; today: string }) {
  const router = useRouter();
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            <th>Date</th>
            <th>Ride</th>
            <th>Type</th>
            <th className="num">Dist</th>
            <th className="num">Time</th>
            <th className="num">Elev</th>
            <th className="num">Avg HR</th>
            <th className="num">Load</th>
            <th>Zones</th>
          </tr>
        </thead>
        <tbody>
          {rides.map((r) => (
            <tr key={r.id} className="click" onClick={() => router.push(`/ride?id=${r.id}`)}>
              <td className="muted">{relativeDay(r.localDate, today)}</td>
              <td className="name">
                <Link href={`/ride?id=${r.id}`} onClick={(e) => e.stopPropagation()}>
                  {r.name}
                </Link>
              </td>
              <td>
                <span className="pill">{rideKind(r.sport)}</span>
              </td>
              <td className="num">
                {km(r.distanceMeters)} <span className="faint">km</span>
              </td>
              <td className="num">{clock(r.movingSeconds)}</td>
              <td className="num">{Math.round(r.elevationGainMeters).toLocaleString("en-GB")}</td>
              <td className="num">{r.meanHeartRate ? Math.round(r.meanHeartRate) : "–"}</td>
              <td className="num">
                <Load ride={r} />
              </td>
              <td>
                <ZoneStrip seconds={r.details?.hrZoneSeconds} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const rideCount = (n: number) => `${n.toLocaleString("en-GB")} ride${n === 1 ? "" : "s"}`;

/** ISO week number of the week starting on `monday`. */
function isoWeek(monday: string): number {
  // A week belongs to the year its Thursday is in.
  const thursday = addDays(monday, 3);
  return Math.floor((dayNumber(thursday) - dayNumber(`${thursday.slice(0, 4)}-01-01`)) / 7) + 1;
}

/** How the riding splits between easy, tempo and hard, in a sentence. */
function polarisation(zones: number[]): string {
  const total = zones.reduce((a, b) => a + b, 0);
  if (total === 0) return "No heart-rate data in the last 4 weeks.";
  const easy = (zones[0] + zones[1]) / total;
  const tempo = zones[2] / total;
  const hard = (zones[3] + zones[4]) / total;
  const percent = (share: number) => `${Math.round(share * 100)}%`;
  let verdict = "";
  if (easy >= 0.75 && hard >= 0.05) verdict = " Close to an 80/20 polarised split.";
  else if (tempo > 0.25) verdict = ' A lot of tempo (Z3) "grey zone" riding.';
  else if (hard < 0.05) verdict = " Very little intensity above threshold.";
  return `Easy ${percent(easy)} · tempo ${percent(tempo)} · hard ${percent(hard)}.${verdict}`;
}
