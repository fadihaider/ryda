"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, Page, PageHeader, Segmented, Tile, Tiles, ZoneBars } from "@/components/ui";
import { detectClimbs } from "@/lib/analysis/climbs";
import { BEST_TIME_DISTANCES, PEAK_HR_WINDOWS, rideDetails } from "@/lib/analysis/details";
import { filterHeartRate, heartProfile, type HeartProfile } from "@/lib/analysis/heart";
import { computeRideMetrics, energyFor, type RideMetrics } from "@/lib/analysis/metrics";
import { buildPauseAxis } from "@/lib/analysis/pause-axis";
import { estimatePower } from "@/lib/analysis/power";
import { movingAverage } from "@/lib/analysis/signal";
import type { RideMeta, RideStreams } from "@/lib/analysis/types";
import { wPrimeBalance } from "@/lib/analysis/w-prime";
import {
  HEART_RATE_ZONES,
  movingOnly,
  POWER_ZONES,
  ZONE_SMOOTH_HALF_WINDOW,
  zoneBreakdown,
} from "@/lib/analysis/zones";
import { CursorStore, type Selection } from "@/lib/cursor-store";
import { clock, distanceName, durationName, km, kmh } from "@/lib/format";
import {
  DEFAULT_SETTINGS,
  loadSettings,
  toProfile,
  type RiderSettings,
} from "@/lib/rider-settings";
import { onLibraryChange } from "@/lib/store/library";
import { ClimbPanel } from "./climb-panel";
import { ConfidenceNote } from "./confidence-note";
import { RideMapLoader } from "./map-loader";
import { RiderSettingsPanel } from "./rider-settings-panel";
import { SameRoute } from "./same-route";
import { StreamStack, type Stream } from "./stream-stack";

/**
 * Work capacity above threshold, joules.
 *
 * A season-long power curve can fit this per rider, but that fit needs repeated
 * maximal efforts between two and fifteen minutes, and it is not worth a knob in
 * settings: 20 kJ is the usual order of magnitude, and with modelled rather than
 * measured power the trace is only ever read for its shape.
 */
const DEFAULT_W_PRIME_J = 20_000;

/** Below this the tank never emptied enough for the trace to say anything. */
const W_PRIME_VISIBLE_DEPLETION = 0.02;

/** What the map's line can be coloured by. "route" is the plain accent line. */
const MAP_COLOURS = [
  { value: "route", label: "Route" },
  { value: "power", label: "Power" },
  { value: "heartrate", label: "HR" },
  { value: "speed", label: "Speed" },
  { value: "altitude", label: "Elev" },
] as const;
type MapColour = (typeof MAP_COLOURS)[number]["value"];

export interface RideViewProps {
  streams: RideStreams;
  meta: RideMeta;
  name: string;
  startedAt: string;
  /** Its id in the library, when it is stored there. */
  rideId?: string;
  /**
   * Calories the recording device wrote into the file, when it wrote any.
   * Not derivable from the streams — it models metabolic cost from heart rate,
   * where everything computed here is mechanical work at the pedals.
   */
  reportedCalories?: number | null;
  /** The matching Strava activity, for a link back to it. */
  stravaActivityId?: number | null;
  /** Strava's estimate of mean power, when it made one. */
  stravaAverageWatts?: number | null;
}

export function RideView({
  streams,
  meta,
  name,
  startedAt,
  rideId,
  reportedCalories,
  stravaActivityId,
  stravaAverageWatts,
}: RideViewProps) {
  const [xIsDistance, setXIsDistance] = useState(true);
  const [mapColour, setMapColour] = useState<MapColour>("route");
  const [selection, setSelection] = useState<Selection | null>(null);

  // One store per mounted ride view; charts and the map both talk to it.
  const cursor = useMemo(() => new CursorStore(), []);

  // Server render must match the client's first paint, so start from defaults
  // and adopt the stored settings after mount.
  const [settings, setSettings] = useState<RiderSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    const read = () => setSettings(loadSettings());
    read();
    // A sync can bring settings changed on another device.
    return onLibraryChange(read);
  }, []);

  const profile = useMemo(() => toProfile(settings), [settings]);
  const ftp = profile.ftp ?? DEFAULT_SETTINGS.ftp;
  const riderKg = settings.configured ? settings.riderKg : undefined;
  const hasMeasuredPower = streams.power !== undefined;

  const power = useMemo(
    () => estimatePower(streams, meta, profile),
    [streams, meta, profile],
  );

  const axis = useMemo(
    () => buildPauseAxis(xIsDistance ? streams.distance : streams.time, streams.paused, xIsDistance),
    [xIsDistance, streams.distance, streams.time, streams.paused],
  );

  const heart = useMemo(() => heartProfile(settings), [settings]);
  const whole = useMemo(
    () => rangeMetrics(streams, power.watts, 0, meta.n, ftp, heart),
    [streams, power.watts, meta.n, ftp, heart],
  );
  // Selecting a range recomputes every statistic for just that range. This is
  // the thing that makes a ride analyser feel alive, and Strava has no
  // equivalent.
  const selected = useMemo(
    () =>
      selection &&
      rangeMetrics(streams, power.watts, selection.from, selection.to + 1, ftp, heart),
    [selection, streams, power.watts, ftp, heart],
  );

  const climbs = useMemo(() => detectClimbs(streams, power.watts), [streams, power.watts]);
  const highlights = useMemo(
    () =>
      // Orange over a line already coloured by a channel would hide the channel.
      mapColour === "route"
        ? climbs.map((c, i) => ({
            from: c.from,
            to: c.to,
            label: `Climb ${i + 1}: ${km(c.lengthMeters)} km @ ${c.meanGrade.toFixed(1)}%`,
          }))
        : [],
    [climbs, mapColour],
  );
  const chosenClimb = climbs.findIndex(
    (c) => c.from === selection?.from && c.to === selection.to,
  );

  const channel = useMemo(() => {
    switch (mapColour) {
      case "power":
        return { values: power.watts, color: "--ch-power" };
      case "heartrate":
        return streams.heartrate ? { values: streams.heartrate, color: "--ch-hr" } : null;
      case "speed":
        return streams.speed ? { values: streams.speed, color: "--ch-speed" } : null;
      case "altitude":
        return { values: streams.altitude, color: "--ch-elevation" };
      default:
        return null;
    }
  }, [mapColour, power.watts, streams]);

  const details = useMemo(() => rideDetails(streams, settings), [streams, settings]);
  const maxHeartRate = useMemo(
    () =>
      streams.heartrate
        ? filterHeartRate(streams.heartrate, streams.paused).reduce((m, v) => (v > m ? v : m), 0)
        : 0,
    [streams],
  );
  const heartZones = useMemo(
    () =>
      streams.heartrate && settings.lthr > 0
        ? zoneBreakdown(
            movingOnly(
              filterHeartRate(streams.heartrate, streams.paused),
              streams.distance,
              streams.time,
              streams.paused,
            ),
            settings.lthr,
            HEART_RATE_ZONES,
            "bpm",
          )
        : null,
    [streams, settings.lthr],
  );
  const powerZones = useMemo(
    () =>
      zoneBreakdown(
        movingOnly(power.watts, streams.distance, streams.time, streams.paused),
        ftp,
        POWER_ZONES,
        "W",
      ),
    [streams, power.watts, ftp],
  );

  // W′ balance: how much of the finite capacity above threshold is left at each
  // moment, which is why the fourth climb hurts more than the first at the same
  // power. Threshold stands in for critical power — they are not the same
  // quantity, but they are within a few watts of each other for most riders and
  // the difference is far inside this model's error.
  //
  // Fed the smoothed stream when power is modelled rather than measured. W′
  // balance integrates everything above threshold, so it is exactly as sharp as
  // its input's upper tail — and this model's upper tail is artefact. Run raw,
  // it reported 100% depletion on a four-hour endurance ride, which is the
  // estimator's spikes being read as repeated sprints. Smoothing to the
  // resolution the model actually has is the same restraint that keeps
  // sub-five-minute values off the power curve.
  const wBalance = useMemo(
    () =>
      wPrimeBalance(
        hasMeasuredPower ? power.watts : movingAverage(power.watts, ZONE_SMOOTH_HALF_WINDOW),
        ftp,
        DEFAULT_W_PRIME_J,
      ),
    [power.watts, hasMeasuredPower, ftp],
  );
  const wDepleted = wBalance.maxDepletion > W_PRIME_VISIBLE_DEPLETION;

  const stack = useMemo<Stream[]>(() => {
    const out: Stream[] = [
      { key: "altitude", label: "Elevation", unit: "m", color: "--ch-elevation", values: streams.altitude, height: 90, fill: true },
    ];
    if (streams.speed) {
      out.push({ key: "speed", label: "Speed", unit: "km/h", color: "--ch-speed", values: streams.speed.map((v) => v * 3.6), height: 90, digits: 1 });
    }
    if (streams.heartrate) {
      out.push({
        key: "heartrate",
        label: "Heart rate",
        unit: "bpm",
        color: "--ch-hr",
        // A strap that lost contact writes zero.
        values: streams.heartrate.map((v) => (v > 0 ? v : NaN)),
        height: 100,
        reference: settings.lthr > 0 ? { value: settings.lthr, label: `LTHR ${settings.lthr}` } : undefined,
      });
    }
    out.push({
      key: "power",
      label: hasMeasuredPower ? "Power" : "Est. power",
      unit: "W",
      color: "--ch-power",
      values: power.watts,
      height: 90,
      fromZero: true,
    });
    if (streams.cadence) {
      out.push({ key: "cadence", label: "Cadence", unit: "rpm", color: "--ch-cadence", values: streams.cadence, height: 70 });
    }
    if (wDepleted) {
      out.push({
        key: "wbal",
        label: "W′ balance",
        unit: "kJ",
        color: "--ch-wbal",
        values: wBalance.balance.map((j) => j / 1000),
        height: 70,
        digits: 1,
      });
    }
    return out;
  }, [streams, power.watts, hasMeasuredPower, settings.lthr, wBalance, wDepleted]);

  // The device's own figure when the file carried one, otherwise derived from
  // work. The tile says which, because they answer different questions and
  // differ by roughly a factor of two on the same ride.
  const energy = energyFor(reportedCalories, whole.meanPower, whole.movingSeconds);
  const peaks = PEAK_HR_WINDOWS.filter((w) => details.peakHr[w] !== undefined);
  const fastest = BEST_TIME_DISTANCES.filter((d) => details.bestTimes[d] !== undefined);

  return (
    <Page>
      <PageHeader title={name} sub={formatStart(startedAt)} below>
        <SameRoute rideId={rideId} />
        <RiderSettingsPanel settings={settings} onChange={setSettings} />
        {stravaActivityId ? (
          <a
            className="btn ghost"
            href={`https://www.strava.com/activities/${stravaActivityId}`}
            target="_blank"
            rel="noopener noreferrer"
            title="View this ride on Strava"
          >
            Strava ↗
          </a>
        ) : null}
      </PageHeader>

      <Tiles>
        <Tile label="Distance" value={km(whole.distanceMeters)} unit="km" />
        <Tile
          label="Moving time"
          value={clock(whole.movingSeconds)}
          sub={`elapsed ${clock(whole.durationSeconds)}`}
        />
        <Tile
          label="Elevation"
          value={Math.round(whole.elevationGainMeters).toLocaleString("en-GB")}
          unit="m"
          sub={climbs.length > 0 ? `${climbs.length} climb${climbs.length > 1 ? "s" : ""}` : "no climbs"}
        />
        <Tile
          label="Avg speed"
          value={kmh(whole.distanceMeters, whole.movingSeconds)}
          unit="km/h"
          sub="while moving"
        />
        <Tile
          label="Avg HR"
          value={whole.meanHeartRate ? Math.round(whole.meanHeartRate) : "–"}
          unit="bpm"
          sub={maxHeartRate > 0 ? `max ${Math.round(maxHeartRate)}` : "no heart rate"}
        />
        <Tile
          label="Load"
          value={Math.round(whole.load)}
          sub={loadSource(whole, hasMeasuredPower)}
          title={
            whole.loadSource === "heart-rate"
              ? `From heart rate: 100 is one hour at threshold. By power it would be ${Math.round(whole.powerLoad)}.`
              : "100 is one hour at threshold power."
          }
        />
        <Tile
          label="Weighted"
          value={Math.round(whole.weightedPower)}
          unit="W"
          sub={riderKg ? `${(whole.weightedPower / riderKg).toFixed(2)} W/kg` : estimated(hasMeasuredPower)}
          title={`30-second weighted, ${hasMeasuredPower ? "measured" : "estimated"}`}
        />
        <Tile
          label="Intensity"
          value={whole.intensity.toFixed(2)}
          sub={`vs ${Math.round(ftp)} W`}
          title="Weighted power as a fraction of threshold power"
        />
        <Tile
          label="Energy"
          value={Math.round(energy.calories).toLocaleString("en-GB")}
          unit="kcal"
          sub={energy.source === "device" ? "from device" : "from work"}
        />
        <Tile
          label="Decoupling"
          value={whole.decoupling ? signedPercent(whole.decoupling.percent) : "n/a"}
          unit={whole.decoupling ? "%" : undefined}
          sub={
            !whole.decoupling
              ? "needs heart rate"
              : whole.decoupling.percent < 5
                ? "well coupled"
                : "aerobic drift"
          }
          title="How much power per heartbeat dropped from the first half to the second. Under 5% suggests good aerobic endurance."
        />
      </Tiles>

      <div className="grid g-main">
        <section className="card self-stretch" style={{ padding: 8 }}>
          {/* As tall as the cards beside it, which grow when a section is selected. */}
          <div className="map relative" style={{ height: "100%", minHeight: 360 }}>
            <div className="absolute inset-0">
              <RideMapLoader
                latlng={streams.latlng ?? NO_POSITIONS}
                distance={streams.distance}
                channel={channel}
                highlights={highlights}
                cursor={cursor}
                selection={selection}
              />
            </div>
            {streams.latlng ? (
              <div className="absolute right-2.5 top-2.5 z-[2]">
                <Segmented
                  label="Colour the route by"
                  options={MAP_COLOURS.filter(
                    (c) =>
                      (c.value !== "heartrate" || streams.heartrate) &&
                      (c.value !== "speed" || streams.speed),
                  )}
                  value={mapColour}
                  onChange={setMapColour}
                />
              </div>
            ) : null}
          </div>
        </section>
        <div className="stack">
          {selected ? (
            <Card
              className="range-panel"
              title={chosenClimb >= 0 ? `Climb ${chosenClimb + 1}` : "Selection"}
              aside={
                <button className="btn ghost small" onClick={() => setSelection(null)}>
                  Clear ✕
                </button>
              }
            >
              <SelectionFigures metrics={selected} riderKg={riderKg} hasMeasuredPower={hasMeasuredPower} />
            </Card>
          ) : null}
          <Card
            title="HR zones"
            hint={
              settings.lthr > 0
                ? `LTHR ${settings.lthr}${settings.maxHr > 0 ? ` · max ${settings.maxHr}` : ""}`
                : undefined
            }
          >
            {heartZones ? (
              <ZoneBars slices={heartZones} />
            ) : (
              <div className="faint">
                {streams.heartrate
                  ? "Set your threshold heart rate to see these. It is measured rather than modelled, so without a power meter it says more than the power zones do."
                  : "No heart-rate data"}
              </div>
            )}
          </Card>
          {peaks.length > 0 ? (
            <Card title="Peak heart rate">
              <div className="row" style={{ gap: 14 }}>
                {peaks.map((w) => (
                  <div key={w}>
                    <div className="small faint">{durationName(w)}</div>
                    <div className="num" style={{ fontSize: 15 }}>
                      {Math.round(details.peakHr[w])}
                    </div>
                  </div>
                ))}
              </div>
            </Card>
          ) : null}
        </div>
      </div>

      <Card
        title="Streams"
        aside={
          <Segmented
            label="Horizontal axis"
            options={[
              { value: "distance", label: "Distance" },
              { value: "time", label: "Time" },
            ]}
            value={xIsDistance ? "distance" : "time"}
            onChange={(v) => setXIsDistance(v === "distance")}
          />
        }
      >
        <StreamStack
          streams={stack}
          axis={axis}
          xIsDistance={xIsDistance}
          time={streams.time}
          cursor={cursor}
          selection={selection}
          onSelect={setSelection}
        />
      </Card>

      <ClimbPanel
        climbs={climbs}
        selection={selection}
        onSelect={setSelection}
        hasMeasuredPower={hasMeasuredPower}
        riderKg={riderKg}
      />

      <div className="grid g3 min-[1101px]:grid-cols-[1.35fr_1fr_1fr]">
          <Card
            title="Power zones"
            hint={`${hasMeasuredPower ? "" : "estimated · "}FTP ${Math.round(ftp)} W`}
            note={
              hasMeasuredPower
                ? undefined
                : "The top three depend on efforts too short for the estimate to resolve. Read the shape, and take heart rate as the measurement."
            }
          >
            <ZoneBars slices={powerZones} />
          </Card>
          <Card title={hasMeasuredPower ? "Power" : "Power estimate"}>
            <ConfidenceNote confidence={power.confidence} hasMeasuredPower={hasMeasuredPower} />
            <dl className="kv" style={{ marginTop: 10 }}>
              <dt>Mean power, moving</dt>
              <dd>{Math.round(whole.meanPower)} W</dd>
              {stravaAverageWatts && !hasMeasuredPower ? (
                <>
                  <dt>Strava&apos;s own estimate</dt>
                  <dd>{Math.round(stravaAverageWatts)} W</dd>
                </>
              ) : null}
              <dt>Work</dt>
              <dd>{Math.round(whole.kilojoules).toLocaleString("en-GB")} kJ</dd>
              {whole.efficiency ? (
                <>
                  <dt>Efficiency</dt>
                  <dd>{whole.efficiency.toFixed(2)} W/bpm</dd>
                </>
              ) : null}
              <dt>Lowest W′ balance</dt>
              <dd>
                {wDepleted
                  ? `${(wBalance.minimum / 1000).toFixed(1)} of ${DEFAULT_W_PRIME_J / 1000} kJ`
                  : "stayed full"}
              </dd>
            </dl>
          </Card>
        {fastest.length > 0 ? (
          <Card title="Fastest distances" hint="elapsed, stops included">
            <table className="data">
              <thead>
                <tr>
                  <th>Distance</th>
                  <th className="num">Time</th>
                  <th className="num">Speed</th>
                </tr>
              </thead>
              <tbody>
                {fastest.map((d) => (
                  <tr key={d}>
                    <td>{distanceName(d)}</td>
                    <td className="num">{clock(details.bestTimes[d])}</td>
                    <td className="num">
                      {kmh(d, details.bestTimes[d])} <span className="faint">km/h</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Card>
        ) : null}
      </div>
    </Page>
  );
}

const NO_POSITIONS = new Float64Array(0);

const estimated = (hasMeasuredPower: boolean) => (hasMeasuredPower ? "measured" : "estimated");

function loadSource(m: RideMetrics, hasMeasuredPower: boolean): string {
  if (m.loadSource === "heart-rate") return "from heart rate";
  return hasMeasuredPower ? "from power" : "from est. power";
}

/** "+4.4" or "−0.1". */
const signedPercent = (v: number) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toFixed(1)}`;

/** Every figure the tiles show for the ride, for the selected part of it. */
function SelectionFigures({
  metrics: m,
  riderKg,
  hasMeasuredPower,
}: {
  metrics: RideMetrics;
  riderKg?: number;
  hasMeasuredPower: boolean;
}) {
  const rows: [string, React.ReactNode][] = [
    ["Distance", `${km(m.distanceMeters, 2)} km`],
    [
      "Time (moving)",
      <>
        {clock(m.movingSeconds)} <span className="faint">/ {clock(m.durationSeconds)}</span>
      </>,
    ],
    ["Avg speed", `${kmh(m.distanceMeters, m.movingSeconds)} km/h`],
    ["Avg HR", m.meanHeartRate ? `${Math.round(m.meanHeartRate)} bpm` : "–"],
    ["Elevation gain", `${Math.round(m.elevationGainMeters)} m`],
    [
      hasMeasuredPower ? "Avg power" : "Est. avg power",
      `${Math.round(m.meanPower)} W${riderKg ? ` · ${(m.meanPower / riderKg).toFixed(2)} W/kg` : ""}`,
    ],
    ["Weighted power", `${Math.round(m.weightedPower)} W`],
    ["Intensity", m.intensity.toFixed(2)],
    ["Load", Math.round(m.load)],
    ["Work", `${Math.round(m.kilojoules).toLocaleString("en-GB")} kJ`],
    ["Decoupling", m.decoupling ? `${signedPercent(m.decoupling.percent)}%` : "n/a"],
  ];
  return (
    <dl className="kv">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt>{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function rangeMetrics(
  streams: RideStreams,
  watts: Float32Array,
  from: number,
  to: number,
  ftp: number,
  heart: HeartProfile | null,
) {
  return computeRideMetrics({
    watts: watts.subarray(from, to),
    time: streams.time.subarray(from, to),
    distance: streams.distance.subarray(from, to),
    altitude: streams.altitude.subarray(from, to),
    heartrate: streams.heartrate?.subarray(from, to),
    paused: streams.paused?.subarray(from, to),
    ftp,
    heart,
  });
}

/** "Fri, 11 Dec 2026 · 18:53" on this browser's clock. */
function formatStart(iso: string): string {
  const d = new Date(iso);
  const date = d.toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
  return `${date} · ${d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}`;
}
