"use client";

import { useMemo, useState } from "react";
import { LinesMapLoader } from "@/components/map/lines-map-loader";
import type { MapLine } from "@/components/map/lines-map";
import { Empty, Page, PageHeader, Segmented, UpdatingNote } from "@/components/ui";
import { decodePolyline, metresBetween, type LatLng } from "@/lib/analysis/track";
import { km } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import type { RideSummary } from "@/lib/store/rides";

const inYear = (r: RideSummary, year: string) => year === "all" || r.localDate.startsWith(year);

const PERIODS = [
  { value: "90", label: "90d" },
  { value: "365", label: "1y" },
  { value: "all", label: "All" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const inPeriod = (r: RideSummary, period: Period) =>
  period === "all" || Date.now() - Date.parse(r.startedAt) <= Number(period) * 86_400_000;

/** Rides starting further apart than this do not fit one useful view. */
const AREA_METRES = 60_000;

/** Which tracks start in the area ridden most. Two cities on one map are two dots. */
function inMainArea(tracks: LatLng[][]): boolean[] {
  const near = tracks.map((a) => tracks.map((b) => metresBetween(a[0], b[0]) < AREA_METRES));
  const count = (row: boolean[]) => row.filter(Boolean).length;
  return near.reduce((best, row) => (count(row) > count(best) ? row : best), []);
}

export function HeatmapView() {
  const { rides, updating } = useLibrary();
  const [year, setYear] = useState("all");
  const [period, setPeriod] = useState<Period>("all");

  const tracked = useMemo(() => (rides ?? []).filter((r) => r.details?.track), [rides]);
  const years = useMemo(
    () => [...new Set(tracked.map((r) => r.localDate.slice(0, 4)))].sort(),
    [tracked],
  );
  const shown = useMemo(
    () => tracked.filter((r) => inYear(r, year) && inPeriod(r, period)),
    [tracked, year, period],
  );
  const lines = useMemo<MapLine[]>(() => {
    const tracks = shown.map((r) => decodePolyline(r.details!.track!));
    const main = inMainArea(tracks);
    return shown.map((r, i) => ({
      id: r.id,
      points: tracks[i],
      // Many faint strokes stack up where you ride most.
      opacity: Math.max(0.12, Math.min(0.5, 25 / shown.length)),
      outlying: !main[i],
    }));
  }, [shown]);
  const elsewhere = lines.filter((l) => l.outlying).length;
  const noGps = (rides ?? []).filter((r) => r.details && !r.details.track).length;
  const distance = shown.reduce((sum, r) => sum + r.distanceMeters, 0);

  return (
    <Page>
      <PageHeader title="Heatmap" sub={tracked.length ? `${shown.length} outdoor ${shown.length === 1 ? "ride" : "rides"} · ${km(distance, 0)} km` : undefined}>
        {years.length > 1 ? (
          <select aria-label="Year" value={year} onChange={(e) => setYear(e.target.value)}>
            <option value="all">All years</option>
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        ) : null}
        {tracked.length ? <Segmented label="Period" value={period} onChange={setPeriod} options={PERIODS} /> : null}
      </PageHeader>
      <UpdatingNote updating={updating} />
      {rides === null ? (
        <Empty>Loading rides…</Empty>
      ) : tracked.length === 0 ? (
        <Empty>
          {rides.length === 0
            ? "No rides yet. Add some on the Import page."
            : "None of your rides has a GPS track, so there is nothing to draw."}
        </Empty>
      ) : shown.length === 0 ? (
        <Empty>No GPS rides in this period</Empty>
      ) : (
        <>
          <div className="map" style={{ height: "max(420px, calc(100dvh - 150px))" }}>
            <LinesMapLoader lines={lines} label="Map of every ride track" weight="heat" />
          </div>
          {elsewhere > 0 || noGps > 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              {noGps > 0 ? `${noGps} ride${noGps === 1 ? "" : "s"} without GPS not drawn. ` : ""}
              {elsewhere > 0
                ? `Opens where you ride most. ${elsewhere} ride${elsewhere === 1 ? " is" : "s are"} somewhere else; zoom out to find ${elsewhere === 1 ? "it" : "them"}.`
                : ""}
            </p>
          ) : null}
        </>
      )}
    </Page>
  );
}
