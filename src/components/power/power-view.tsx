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
import { Key, Page, PageHeader, Panel, Stat, Stats, UpdatingNote } from "@/components/ui";
import { day } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import { listCurves, type DatedCurve, type RideSummary } from "@/lib/store/rides";
import { DEFAULT_SETTINGS, loadSettings, type RiderSettings } from "@/lib/rider-settings";
import { PowerCurveChart, formatDuration, type CurveSeries } from "./power-curve-chart";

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

export function PowerView() {
  const [curves, setCurves] = useState<DatedCurve[] | null>(null);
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
    const cutoff = daysAgo(90);
    return {
      allTime: envelope(curves, floor),
      recent: envelope(curves.filter((c) => c.localDate >= cutoff), floor),
    };
  }, [curves, floor]);

  // Stable, because the chart is rebuilt whenever this changes.
  const series = useMemo<CurveSeries[]>(() => {
    if (!allTime) return [];
    const all: CurveSeries = { label: "All time", colorToken: "--ch-power", watts: allTime.watts, dashed: true };
    return recent
      ? [{ label: "Last 90 days", colorToken: "--ch-hr", watts: recent.watts }, all]
      : [all];
  }, [allTime, recent]);

  if (curves === null) {
    return <Page><p className="text-[13px] text-ink-muted">Loading…</p></Page>;
  }

  if (!allTime) {
    return (
      <Page>
        <PageHeader title="Power" />
        <p className="max-w-prose text-[13px] leading-relaxed text-ink-secondary">
          Import some rides and this becomes your power-duration curve — the best
          you have ever held for every duration from five seconds to five hours,
          with the last 90 days drawn against your all-time best so you can see
          which part of the curve is actually moving.
        </p>
      </Page>
    );
  }

  const ftp = estimateFtp(allTime);
  const cp = fitCriticalPower(allTime);
  const mass = settings.configured ? settings.riderKg : null;

  return (
    <Page>
      <PageHeader title="Power">
        Best mean power for every duration, across {curves.length} ride
        {curves.length === 1 ? "" : "s"} · {hasMeter ? "measured where a meter was used, otherwise estimated" : "estimated, not measured"}
      </PageHeader>
      <UpdatingNote updating={updating} />

      <Stats className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-5">
        {(hasMeter ? MEASURED_HIGHLIGHTS : ESTIMATED_HIGHLIGHTS).map((d) => {
          const w = powerAt(allTime, d);
          return (
            <Stat
              key={d}
              label={formatDuration(d)}
              value={w > 0 ? Math.round(w) : "—"}
              unit="W"
              hint={mass && w > 0 ? `${(w / mass).toFixed(2)} W/kg` : undefined}
            />
          );
        })}
      </Stats>

      <div className="mt-5">
        <Panel
          title="Power–duration curve"
          aside={
            <div className="flex items-center gap-4">
              {series.map((s) => (
                <Key key={s.label} color={s.colorToken} label={s.label} />
              ))}
            </div>
          }
        >
          <PowerCurveChart series={series} />
        </Panel>
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <Panel title="Threshold estimate">
          <div className="p-4">
          {ftp ? (
            <>
              <div className="flex items-baseline gap-1.5">
                <span className="figure-hero text-[32px] text-ink">
                  {Math.round(ftp.watts)}
                </span>
                <span className="text-[13px] text-ink-muted">W</span>
                {mass ? (
                  <span className="ml-2 text-[13px] text-ink-secondary">
                    {(ftp.watts / mass).toFixed(2)} W/kg
                  </span>
                ) : null}
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-secondary">
                {ftp.note}
              </p>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-muted">
                Your settings currently use {settings.ftp} W for Intensity and Load.
                {Math.abs(settings.ftp - ftp.watts) > 15
                  ? " Those disagree — worth reconciling."
                  : ""}
              </p>
            </>
          ) : (
            <p className="text-[13px] text-ink-muted">Not enough data yet.</p>
          )}
        </div>
        </Panel>

        <Panel title="Critical power">
          <div className="p-4">
          {cp ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
                <span className="flex items-baseline gap-1.5">
                  <span className="figure-hero text-[32px] text-ink">
                    {Math.round(cp.cp)}
                  </span>
                  <span className="text-[13px] text-ink-muted">W</span>
                </span>
                <span className="flex items-baseline gap-1.5">
                  <span className="figure-hero text-[20px] text-ink">
                    {(cp.wPrime / 1000).toFixed(1)}
                  </span>
                  <span className="text-[13px] text-ink-muted">kJ above CP (W′)</span>
                </span>
              </div>
              <p className="mt-2 text-[12px] leading-relaxed text-ink-secondary">
                Fitted across {cp.points} efforts between two and fifteen minutes
                (R² {cp.r2.toFixed(2)}). Critical power is a physiological
                boundary, unlike threshold, which is defined by an arbitrary hour.
              </p>
              {cp.r2 < 0.9 ? (
                <p
                  className="mt-2 text-[12px] leading-relaxed"
                  style={{ color: "var(--status-warning)" }}
                >
                  The fit is loose, which usually means you have not gone deep
                  enough at these durations for the model to have anything to
                  work with.
                </p>
              ) : null}
            </>
          ) : (
            <p className="text-[13px] text-ink-muted">
              Needs several hard efforts between two and fifteen minutes.
            </p>
          )}
        </div>
        </Panel>
      </div>

      <StravaComparison rides={rides} />

      <div className="mt-4 space-y-2 text-[12px] leading-relaxed text-ink-muted">
        <p>
          Every number here comes from modelled power, so it inherits that
          model&apos;s error — roughly ±30–40 W at best, and worse in wind or a bunch.
          The shape of the curve and how it moves over time are far more trustworthy
          than any single value on it.
        </p>
        {hasMeter ? null : (
          <p>
            <span className="text-ink-secondary">
              The curve starts at five minutes on purpose.
            </span>{" "}
            Shorter efforts are dominated by two things that are not effort: the
            acceleration term, which is differentiated GPS speed, and fast descents
            — with no cadence sensor there is no way to tell a sprint from
            freewheeling, and drag at 60 km/h computes to around 850 W either way.
            Those numbers would be fictional rather than merely uncertain, so they
            are not shown. Ride with a power meter once and the full curve appears.
          </p>
        )}
      </div>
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

function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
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
    <div className="mt-5">
      <Panel
        title="Ryda against Strava"
        aside={<Key label="Median Ryda ÷ Strava">{median.toFixed(2)}</Key>}
        note="This compares two estimates and calibrates neither. Only a ride with a real power meter could say which is closer. Ryda's figure is the mean over moving time."
      >
        <div
          tabIndex={0}
          role="region"
          aria-label="Ryda and Strava mean power by ride"
          className="max-h-72 overflow-auto"
        >
          <table className="w-full border-collapse text-[13px]">
            <thead>
              <tr className="bg-surface-2 text-right text-[11px] uppercase tracking-wide text-ink-muted">
                <th scope="col" className="px-4 py-2 text-left font-medium">Ride</th>
                <th scope="col" className="px-3 py-2 font-medium">Ryda W</th>
                <th scope="col" className="px-3 py-2 font-medium">Strava W</th>
                <th scope="col" className="px-4 py-2 font-medium">Ratio</th>
              </tr>
            </thead>
            <tbody className="tabular-nums text-ink-secondary">
              {rows.map((r) => (
                <tr key={r.id} className="border-t border-hairline text-right">
                  <td className="px-4 py-2 text-left">
                    <Link
                      href={{ pathname: "/ride", query: { id: r.id } }}
                      className="text-ink hover:underline"
                    >
                      {r.name}
                    </Link>
                    <div className="text-[11px] text-ink-muted">{day(r.localDate)}</div>
                  </td>
                  <td className="px-3 py-2">{Math.round(r.meanPower)}</td>
                  <td className="px-3 py-2">{Math.round(r.stravaAverageWatts!)}</td>
                  <td className="px-4 py-2">{(r.meanPower / r.stravaAverageWatts!).toFixed(2)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
