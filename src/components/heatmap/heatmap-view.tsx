"use client";

import { useMemo, useState } from "react";
import { LinesMapLoader } from "@/components/map/lines-map-loader";
import type { MapLine } from "@/components/map/lines-map";
import { Page, PageHeader, Segmented, Stat, Stats, UpdatingNote } from "@/components/ui";
import { decodePolyline, metresBetween, type LatLng } from "@/lib/analysis/track";
import { km } from "@/lib/format";
import { useLibrary } from "@/lib/store/library";
import type { RideSummary } from "@/lib/store/rides";

const inYear = (r: RideSummary, year: string) => year === "all" || r.localDate.startsWith(year);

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

  const tracked = useMemo(() => (rides ?? []).filter((r) => r.details?.track), [rides]);
  const years = useMemo(
    () => [...new Set(tracked.map((r) => r.localDate.slice(0, 4)))].sort(),
    [tracked],
  );
  const shown = useMemo(() => tracked.filter((r) => inYear(r, year)), [tracked, year]);
  const lines = useMemo<MapLine[]>(() => {
    const tracks = shown.map((r) => decodePolyline(r.details!.track!));
    const main = inMainArea(tracks);
    return shown.map((r, i) => ({
      id: r.id,
      points: tracks[i],
      color: "--ch-wbal",
      // Fewer rides need more weight each, or the map looks empty.
      opacity: Math.min(0.5, Math.max(0.12, 6 / shown.length)),
      outlying: !main[i],
    }));
  }, [shown]);
  const elsewhere = lines.filter((l) => l.outlying).length;
  const noGps = (rides ?? []).filter((r) => r.details && !r.details.track && inYear(r, year)).length;

  return (
    <Page>
      <PageHeader
        title="Heatmap"
        aside={
          years.length > 1 ? (
            <Segmented
              label="Year"
              value={year}
              onChange={setYear}
              options={[{ value: "all", label: "All" }, ...years.map((y) => ({ value: y, label: y }))]}
            />
          ) : undefined
        }
      >
        Every track on one map. Roads you ride often show brighter.
      </PageHeader>
      <UpdatingNote updating={updating} />
      {rides === null ? (
        <p className="text-[13px] text-ink-muted">Loading your rides…</p>
      ) : tracked.length === 0 ? (
        <p className="max-w-prose text-[13px] leading-relaxed text-ink-secondary">
          {rides.length === 0
            ? "No rides saved yet. Import some from the library."
            : "None of your rides has a GPS track, so there is nothing to draw."}
        </p>
      ) : (
        <>
          <Stats className="grid-cols-2">
            <Stat label="Rides" value={shown.length} hint={noGps > 0 ? `${noGps} without GPS, not drawn` : undefined} />
            <Stat
              label="Distance"
              value={km(shown.reduce((sum, r) => sum + r.distanceMeters, 0), 0)}
              unit="km"
            />
          </Stats>
          <div className="mt-5 h-[60vh] min-h-[360px] overflow-hidden rounded-xl border border-hairline">
            <LinesMapLoader lines={lines} label="Map of every ride track" />
          </div>
          {elsewhere > 0 ? (
            <p className="mt-3 text-[12px] text-ink-muted">
              Opens where you ride most. {elsewhere} ride{elsewhere === 1 ? " is" : "s are"} somewhere
              else; zoom out to find {elsewhere === 1 ? "it" : "them"}.
            </p>
          ) : null}
        </>
      )}
    </Page>
  );
}
