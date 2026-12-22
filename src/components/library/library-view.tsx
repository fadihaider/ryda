"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useMemo, useRef, useState } from "react";
import { Card, Empty, Load, Page, PageHeader, Segmented, SortHeader, UpdatingNote, ZoneStrip } from "@/components/ui";
import { addDays } from "@/components/trend/weekly";
import { energyFor } from "@/lib/analysis/metrics";
import { clock, day, km, kmh, today } from "@/lib/format";
import { rideKind } from "@/lib/ingest/sport";
import { DEFAULT_SETTINGS, loadSettings } from "@/lib/rider-settings";
import { dismissRides } from "@/lib/store/dismissed";
import { importFiles, recomputeAll, type ImportOutcome } from "@/lib/store/import";
import { libraryChanged, useLibrary } from "@/lib/store/library";
import { clearAll, deleteRide } from "@/lib/store/rides";
import { syncQuietly } from "@/lib/sync/client";

type SortKey = "date" | "distance" | "moving" | "climb" | "speed" | "power" | "hr" | "load" | "energy";

const PERIODS = [
  { value: "30", label: "30d" },
  { value: "90", label: "90d" },
  { value: "365", label: "1y" },
  { value: "all", label: "All" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

export function LibraryView() {
  const { rides, updating } = useLibrary();
  const router = useRouter();
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [outcome, setOutcome] = useState<ImportOutcome | null>(null);
  const [dragging, setDragging] = useState(false);
  const [recomputing, setRecomputing] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const [q, setQ] = useState("");
  const [period, setPeriod] = useState<Period>("all");
  const [type, setType] = useState("");
  const [hrOnly, setHrOnly] = useState(false);
  const [sort, setSort] = useState<{ key: SortKey; order: "asc" | "desc" }>({ key: "date", order: "desc" });

  const handleFiles = useCallback(async (files: File[]) => {
    const usable = files.filter((f) => /\.(fit|gpx|tcx)(\.gz)?$/i.test(f.name));
    if (usable.length === 0) return;
    setOutcome(null);
    setProgress({ done: 0, total: usable.length });
    const settings = loadSettings() ?? DEFAULT_SETTINGS;
    const result = await importFiles(usable, settings, (p) =>
      setProgress({ done: p.index + 1, total: p.total }),
    );
    setProgress(null);
    setOutcome(result);
    libraryChanged();
    // Carry the new rides up straight away, so "imported" and "on my phone"
    // are the same event rather than two the rider has to connect.
    void syncQuietly();
  }, []);

  const types = useMemo(() => [...new Set((rides ?? []).map((r) => r.sport))], [rides]);

  const rows = useMemo(() => {
    const cutoff = period === "all" ? "" : addDays(today(), -Number(period));
    const ql = q.trim().toLowerCase();
    const out = (rides ?? [])
      .filter(
        (r) =>
          (!type || r.sport === type) &&
          (!hrOnly || r.meanHeartRate !== null) &&
          (!cutoff || r.localDate >= cutoff) &&
          (!ql || r.name.toLowerCase().includes(ql)),
      )
      .map((r) => ({
        r,
        energy: energyFor(r.reportedCalories, r.meanPower, r.movingSeconds).calories,
      }));
    const value = (x: (typeof out)[number]): number | string => {
      switch (sort.key) {
        case "date": return x.r.startedAt;
        case "distance": return x.r.distanceMeters;
        case "moving": return x.r.movingSeconds;
        case "climb": return x.r.elevationGainMeters;
        case "speed": return x.r.movingSeconds > 0 ? x.r.distanceMeters / x.r.movingSeconds : 0;
        case "power": return x.r.weightedPower;
        case "hr": return x.r.meanHeartRate ?? -Infinity;
        case "load": return x.r.load;
        case "energy": return x.energy;
      }
    };
    const sign = sort.order === "asc" ? 1 : -1;
    out.sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      return (av < bv ? -1 : av > bv ? 1 : 0) * sign;
    });
    return out;
  }, [rides, q, type, period, hrOnly, sort]);

  const totals = useMemo(
    () =>
      rows.reduce(
        (a, { r }) => ({
          d: a.d + r.distanceMeters,
          t: a.t + r.movingSeconds,
          e: a.e + r.elevationGainMeters,
        }),
        { d: 0, t: 0, e: 0 },
      ),
    [rows],
  );

  const busy = progress !== null || recomputing !== null;
  const th = (key: SortKey, label: string, numeric = true) => (
    <SortHeader
      label={label}
      numeric={numeric}
      order={sort.key === key ? sort.order : null}
      onSort={() =>
        setSort((s) => ({ key, order: s.key === key && s.order === "desc" ? "asc" : "desc" }))
      }
    />
  );

  async function recompute() {
    setRecomputing("Recomputing…");
    const r = await recomputeAll(loadSettings() ?? DEFAULT_SETTINGS, (d, t) =>
      setRecomputing(`Recomputing ${d} of ${t}…`),
    );
    setRecomputing(null);
    setOutcome({ added: 0, replaced: r.updated, skipped: [], failed: [] });
    libraryChanged();
  }

  async function clear() {
    if (!rides) return;
    if (!confirm(`Remove all ${rides.length} stored rides from this browser? The original files are untouched.`)) {
      return;
    }
    await clearAll();
    dismissRides(rides.map((r) => r.id));
    setOutcome(null);
    libraryChanged();
  }

  const hasRides = rides !== null && rides.length > 0;

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void handleFiles(Array.from(e.dataTransfer.files ?? []));
      }}
    >
      <Page>
        <PageHeader
          title="Rides"
          sub={
            rides
              ? `${rows.length.toLocaleString("en-GB")} ${rows.length === 1 ? "ride" : "rides"} · ${km(totals.d, 0)} km · ${Math.round(totals.t / 3600)} h · ${Math.round(totals.e).toLocaleString("en-GB")} m`
              : undefined
          }
        >
          {hasRides ? (
            <button
              className="btn ghost"
              onClick={() => void recompute()}
              disabled={busy}
              title="Re-run the power model and metrics over the rides already stored here"
            >
              {recomputing ?? "Recompute all"}
            </button>
          ) : null}
          {hasRides ? (
            <button className="btn ghost" onClick={() => void clear()} disabled={busy}>
              Clear all
            </button>
          ) : null}
          <button className="btn" onClick={() => inputRef.current?.click()} disabled={progress !== null}>
            Import files
          </button>
          <input
            ref={inputRef}
            type="file"
            accept=".fit,.gpx,.tcx,.gz"
            multiple
            className="sr-only"
            onChange={(e) => {
              void handleFiles(Array.from(e.target.files ?? []));
              e.target.value = "";
            }}
          />
        </PageHeader>

        {dragging ? (
          <div role="status" className="notice" style={{ margin: 0 }}>
            Drop .fit, .gpx or .tcx files to import them.
          </div>
        ) : null}
        {progress ? (
          <div role="status" className="notice" style={{ margin: 0 }}>
            Importing {progress.done} of {progress.total}…
          </div>
        ) : null}
        <UpdatingNote updating={updating} />
        {outcome ? (
          <div className="notice" style={{ margin: 0 }}>
            {outcome.added} added, {outcome.replaced} updated
            {outcome.skipped.length > 0 ? `, ${outcome.skipped.length} not rides` : ""}
            {outcome.failed.length > 0 ? `, ${outcome.failed.length} unreadable` : ""}.
            {outcome.skipped.length > 0 ? (
              <div className="muted small">
                Walks, runs and anything else were left out: the power model is bicycle physics and would
                report nonsense for them.
              </div>
            ) : null}
            {outcome.failed.slice(0, 5).map((f) => (
              <div key={f.file} className="muted small">
                {f.file}: {f.reason}
              </div>
            ))}
          </div>
        ) : null}

        {rides === null ? (
          <Empty>Loading…</Empty>
        ) : rides.length === 0 ? (
          <Card>
            <Empty>
              No rides yet. Drop .fit, .gpx or .tcx files here, or use Import files. Rides are stored in this
              browser, and in your account when you are signed in. Importing a ride again updates it.
            </Empty>
          </Card>
        ) : (
          <>
            <div className="row">
              <input
                type="search"
                placeholder="Search rides…"
                aria-label="Search rides"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                style={{ width: 220 }}
              />
              <Segmented label="Period" options={PERIODS} value={period} onChange={setPeriod} />
              <select aria-label="Type" value={type} onChange={(e) => setType(e.target.value)}>
                <option value="">All types</option>
                {types.map((t) => (
                  <option key={t} value={t}>
                    {rideKind(t)}
                  </option>
                ))}
              </select>
              <label className="row small muted" style={{ gap: 5 }}>
                <input type="checkbox" checked={hrOnly} onChange={(e) => setHrOnly(e.target.checked)} /> With HR
              </label>
            </div>
            <Card flush>
              <div className="table-wrap" style={{ maxHeight: "calc(100vh - 170px)" }}>
                <table className="data">
                  <thead>
                    <tr>
                      {th("date", "Date", false)}
                      <th>Ride</th>
                      <th>Type</th>
                      {th("distance", "Dist (km)")}
                      {th("moving", "Time")}
                      {th("climb", "Elev (m)")}
                      {th("speed", "Speed (km/h)")}
                      {th("power", "Power (W)")}
                      <th>Trust</th>
                      {th("hr", "Avg HR")}
                      {th("load", "Load")}
                      {th("energy", "Energy")}
                      <th>Zones</th>
                      <th>
                        <span className="sr-only">Delete</span>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map(({ r, energy }) => (
                      <tr
                        key={r.id}
                        className="click"
                        onClick={() => router.push(`/ride?id=${encodeURIComponent(r.id)}`)}
                      >
                        <td className="muted">{day(r.localDate)}</td>
                        <td className="name">
                          <Link
                            href={{ pathname: "/ride", query: { id: r.id } }}
                            onClick={(e) => e.stopPropagation()}
                            style={{ color: "inherit" }}
                          >
                            {r.name}
                          </Link>
                        </td>
                        <td>
                          <span className="pill">{rideKind(r.sport)}</span>
                        </td>
                        <td className="num">{km(r.distanceMeters)}</td>
                        <td className="num">{clock(r.movingSeconds)}</td>
                        <td className="num">{Math.round(r.elevationGainMeters)}</td>
                        <td className="num">{kmh(r.distanceMeters, r.movingSeconds)}</td>
                        <td className="num">{Math.round(r.weightedPower)}</td>
                        <td
                          className="muted"
                          title={
                            r.hasMeasuredPower
                              ? "From a power meter"
                              : "How far to trust the estimated power"
                          }
                        >
                          {r.hasMeasuredPower ? "measured" : r.confidence}
                        </td>
                        <td className="num">{r.meanHeartRate ? Math.round(r.meanHeartRate) : "–"}</td>
                        <td className="num">
                          <Load ride={r} />
                        </td>
                        <td
                          className="num"
                          title={
                            r.reportedCalories
                              ? "Recorded by the device"
                              : "Derived from work done: this file carried no calorie figure"
                          }
                        >
                          {/* A derived figure counts only work at the pedals, so it
                              reads far lower than a device's. Marked rather than
                              silently mixed into the same column. */}
                          {Math.round(energy).toLocaleString("en-GB")}
                          {r.reportedCalories ? "" : "*"}
                        </td>
                        <td>
                          <ZoneStrip seconds={r.details?.hrZoneSeconds} />
                        </td>
                        <td>
                          <button
                            className="btn ghost"
                            style={{ padding: "0 7px", lineHeight: 1.2 }}
                            title="Delete ride"
                            aria-label={`Delete ${r.name}`}
                            onClick={async (e) => {
                              e.stopPropagation();
                              if (!confirm(`Remove "${r.name}" from this browser?`)) return;
                              await deleteRide(r.id);
                              dismissRides([r.id]);
                              libraryChanged();
                            }}
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length === 0 ? <Empty>No rides match.</Empty> : null}
              </div>
            </Card>
          </>
        )}
      </Page>
    </div>
  );
}
