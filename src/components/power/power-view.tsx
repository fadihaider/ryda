"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CURVE_DURATIONS,
  estimateFtp,
  fitCriticalPower,
  powerAt,
  type PowerCurve,
} from "@/lib/analysis/curve";
import { elementwiseMax } from "@/lib/analysis/signal";
import { addDays } from "@/components/trend/weekly";
import { Card, Empty, Page, PageHeader, Segmented, Tile, Tiles, UpdatingNote } from "@/components/ui";
import { day, durationName, today } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import { listCurves, type DatedCurve, type RideSummary } from "@/lib/store/rides";
import { DEFAULT_SETTINGS, loadSettings, type RiderSettings } from "@/lib/rider-settings";
import { PowerCurveChart, type CurveSeries } from "./power-curve-chart";

/**
 * Shortest duration this model has any business reporting, in seconds.
 *
 * Below about five minutes an estimate stops describing the rider. Two things
 * dominate there and neither is effort: the kinetic term, which is
 * differentiated GPS speed, and fast descents — without a cadence sensor there
 * is no way to know the legs have stopped, and aerodynamic drag at 60 km/h
 * computes to roughly 850 W whether you are sprinting or freewheeling.
 *
 * On a real library that produced a "best 5 seconds" of 13.3 W/kg for a rider
 * whose threshold is 1.9 W/kg. Publishing that with a caveat underneath is
 * worse than not publishing it: the number is not uncertain, it is fictional.
 *
 * A real power meter has none of these problems, so the full curve is shown
 * whenever one is present.
 */
const MIN_ESTIMATED_DURATION_S = 300;

const ESTIMATED_HIGHLIGHTS = [300, 600, 1200, 1800, 3600];
const MEASURED_HIGHLIGHTS = [5, 60, 300, 1200, 3600];

const PERIODS = [
  { value: "all", label: "All time" },
  { value: "recent", label: "Last 90 days" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

export function PowerView() {
  const [curves, setCurves] = useState<DatedCurve[] | null>(null);
  const [period, setPeriod] = useState<Period>("all");
  const [settings, setSettings] = useState<RiderSettings>(DEFAULT_SETTINGS);
  const { rides, updating } = useLibrary();
  const hasMeter = rides?.some((r) => r.hasMeasuredPower) ?? false;

  useEffect(() => {
    listCurves()
      .then((c) => {
        setCurves(c);
        setSettings(loadSettings());
      })
      .catch(() => setCurves([]));
    // The curves are rewritten with the rides, so read them again together.
  }, [rides]);

  // Estimated power is only meaningful from a few minutes upward, so the curve
  // is trimmed rather than shown with a disclaimer nobody reads.
  const floor = hasMeter ? 0 : MIN_ESTIMATED_DURATION_S;

  const { allTime, recent } = useMemo(() => {
    if (!curves || curves.length === 0) return { allTime: null, recent: null };
    const cutoff = addDays(today(), -90);
    return {
      allTime: envelope(curves, floor),
      recent: envelope(curves.filter((c) => c.localDate >= cutoff), floor),
    };
  }, [curves, floor]);

  // Stable, because the chart is rebuilt whenever this changes.
  const series = useMemo<CurveSeries[]>(() => {
    if (!allTime) return [];
    // The period being read is the main line; the other is the comparison.
    const line = (label: string, watts: Float32Array, main: boolean): CurveSeries =>
      main ? { label, color: "--ch-power", watts } : { label, color: "--s-gray", watts, dashed: true };
    const all = line("All time", allTime.watts, period === "all");
    return recent ? [line("Last 90 days", recent.watts, period === "recent"), all] : [all];
  }, [allTime, recent, period]);

  if (curves === null) {
    return (
      <Page>
        <PageHeader title="Power" />
        <Empty>Loading…</Empty>
      </Page>
    );
  }

  if (!allTime) {
    return (
      <Page>
        <PageHeader title="Power" />
        <Card>
          <p className="prose" style={{ margin: 0 }}>
            Import some rides and this becomes your power-duration curve: the best you have ever
            held for every duration from five seconds to five hours, with the last 90 days drawn
            against your all-time best so you can see which part of the curve is moving.
          </p>
        </Card>
      </Page>
    );
  }

  const curve = period === "recent" ? recent : allTime;
  const ftp = curve ? estimateFtp(curve) : null;
  const cp = curve ? fitCriticalPower(curve) : null;
  const mass = settings.configured ? settings.riderKg : null;

  return (
    <Page>
      <PageHeader
        title="Power"
        sub={`Best mean power for each duration · ${curves.length} ride${curves.length === 1 ? "" : "s"} · ${hasMeter ? "measured where a meter was used, otherwise estimated" : "estimated, not measured"}`}
      >
        <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
      </PageHeader>
      <UpdatingNote updating={updating} />

      <Tiles>
        {(hasMeter ? MEASURED_HIGHLIGHTS : ESTIMATED_HIGHLIGHTS).map((d) => {
          const w = curve ? powerAt(curve, d) : 0;
          return (
            <Tile
              key={d}
              label={`Best ${durationName(d)}`}
              value={w > 0 ? Math.round(w) : "–"}
              unit="W"
              sub={mass && w > 0 ? `${(w / mass).toFixed(2)} W/kg` : undefined}
            />
          );
        })}
      </Tiles>

      <Card
        title="Power-duration curve"
        hint="best mean power held for each duration"
        note={
          <>
            <p style={{ margin: 0 }}>
              Every figure here comes from modelled power, so it inherits that model&apos;s error:
              roughly ±30–40 W at best, and worse in wind or a bunch. The shape of the curve and
              how it moves over time are far more trustworthy than any single value on it.
            </p>
            {hasMeter ? null : (
              <p style={{ margin: "6px 0 0" }}>
                The curve starts at five minutes on purpose. Shorter efforts are dominated by the
                acceleration term, which is differentiated GPS speed, and by fast descents: with no
                cadence sensor there is no way to tell a sprint from freewheeling, and drag at
                60 km/h computes to around 850 W either way. Those figures would be fictional
                rather than merely uncertain, so they are not shown. Ride with a power meter once
                and the full curve appears.
              </p>
            )}
          </>
        }
      >
        <PowerCurveChart series={series} />
      </Card>

      <div className="grid g2">
        <Card
          title="Threshold estimate"
          hint={period === "recent" ? "last 90 days" : "all time"}
          note={
            ftp ? (
              <>
                {ftp.note}
                {Math.abs(settings.ftp - ftp.watts) > 15
                  ? " Your settings use a different figure for Intensity and Load, which is worth reconciling."
                  : ""}
              </>
            ) : undefined
          }
        >
          {ftp ? (
            <dl className="kv">
              <dt>Threshold</dt>
              <dd>{Math.round(ftp.watts)} W</dd>
              {mass ? (
                <>
                  <dt>Per kilogram</dt>
                  <dd>{(ftp.watts / mass).toFixed(2)} W/kg</dd>
                </>
              ) : null}
              <dt>Used in settings</dt>
              <dd>{settings.ftp} W</dd>
            </dl>
          ) : (
            <p className="muted" style={{ margin: 0 }}>Not enough data yet.</p>
          )}
        </Card>

        <Card
          title="Critical power"
          hint={period === "recent" ? "last 90 days" : "all time"}
          note={
            cp
              ? `Fitted across ${cp.points} efforts between two and fifteen minutes. Critical power is a physiological boundary, unlike threshold, which is defined by an arbitrary hour.${cp.r2 < 0.9 ? " The fit is loose, which usually means you have not gone deep enough at these durations for the model to have anything to work with." : ""}`
              : undefined
          }
        >
          {cp ? (
              <dl className="kv">
                <dt>Critical power</dt>
                <dd>{Math.round(cp.cp)} W</dd>
                <dt>W′ (work above CP)</dt>
                <dd>{(cp.wPrime / 1000).toFixed(1)} kJ</dd>
                <dt>Fit (R²)</dt>
                <dd>{cp.r2.toFixed(2)}</dd>
              </dl>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              Needs several hard efforts between two and fifteen minutes.
            </p>
          )}
        </Card>
      </div>

      <StravaComparison rides={rides} />
    </Page>
  );
}

/** Element-wise max across cached curves — never a re-scan of raw samples. */
function envelope(curves: DatedCurve[], floorSeconds = 0): PowerCurve | null {
  if (curves.length === 0) return null;
  let watts = curves[0].watts;
  for (let i = 1; i < curves.length; i++) {
    watts = elementwiseMax(watts, curves[i].watts);
  }
  if (floorSeconds > 0) {
    // Zero rather than truncate, so indices stay aligned with CURVE_DURATIONS.
    watts = Float32Array.from(watts, (w, i) =>
      CURVE_DURATIONS[i] < floorSeconds ? 0 : w,
    );
  }
  return {
    durations: Int32Array.from(CURVE_DURATIONS),
    watts,
    offsets: new Int32Array(watts.length).fill(-1),
  };
}

/** Both figures are modelled, so this says how far apart two estimates sit and nothing about which is right. */
function StravaComparison({ rides }: { rides: RideSummary[] | null }) {
  const rows = useMemo(
    () =>
      (rides ?? [])
        .filter((r) => !r.hasMeasuredPower && (r.stravaAverageWatts ?? 0) > 0 && r.meanPower > 0)
        .sort((a, b) => b.localDate.localeCompare(a.localDate)),
    [rides],
  );
  if (rows.length === 0) return null;

  const ratios = rows.map((r) => r.meanPower / r.stravaAverageWatts!).sort((a, b) => a - b);
  const mid = Math.floor(ratios.length / 2);
  const median = ratios.length % 2 ? ratios[mid] : (ratios[mid - 1] + ratios[mid]) / 2;

  return (
    <Card
      title="Ryda against Strava"
      hint="mean power by ride"
      aside={
        <span className="muted small">
          Median Ryda ÷ Strava <b className="num" style={{ color: "var(--text-primary)" }}>{median.toFixed(2)}</b>
        </span>
      }
      note="This compares two estimates and calibrates neither. Only a ride with a real power meter could say which is closer. Ryda's figure is the mean over moving time."
    >
      <div
        className="table-wrap"
        tabIndex={0}
        role="region"
        aria-label="Ryda and Strava mean power by ride"
        style={{ maxHeight: 288 }}
      >
        <table className="data">
          <thead>
            <tr>
              <th scope="col">Ride</th>
              <th scope="col" className="num">Ryda W</th>
              <th scope="col" className="num">Strava W</th>
              <th scope="col" className="num">Ratio</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td className="name">
                  <Link href={{ pathname: "/ride", query: { id: r.id } }} className="link">
                    {r.name}
                  </Link>{" "}
                  <span className="faint small">{day(r.localDate)}</span>
                </td>
                <td className="num">{Math.round(r.meanPower)}</td>
                <td className="num">{Math.round(r.stravaAverageWatts!)}</td>
                <td className="num">{(r.meanPower / r.stravaAverageWatts!).toFixed(2)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
