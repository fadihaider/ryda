"use client";

import { useEffect, useMemo, useRef } from "react";
import type uPlot from "uplot";
import { Chart, type Tip } from "@/components/charts/chart";
import { formatStop, type PauseAxis } from "@/lib/analysis/pause-axis";
import type { CursorStore, Selection } from "@/lib/cursor-store";
import { clock } from "@/lib/format";
import { cssVar } from "@/lib/theme";

export interface Stream {
  key: string;
  label: string;
  unit: string;
  /** CSS custom property holding this channel's colour, e.g. "--ch-power". */
  color: string;
  values: ArrayLike<number>;
  height: number;
  /** Decimal places in the readout. */
  digits?: number;
  /** Drawn as a filled area (elevation) rather than a line. */
  fill?: boolean;
  /** Start the axis at zero, with room for the zero to be read. */
  fromZero?: boolean;
  /** A dashed line across the chart, with its name. */
  reference?: { value: number; label: string };
}

export interface StreamStackProps {
  /** Top to bottom. Keep it stable between renders. */
  streams: Stream[];
  /** Shared x axis — riding time with stops squeezed, or cumulative metres. */
  axis: PauseAxis;
  xIsDistance: boolean;
  /** Seconds since the start, for the tooltip. */
  time: ArrayLike<number>;
  cursor: CursorStore;
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
}

/** Width of a stop on the distance axis, where it has no length of its own. */
const DISTANCE_STOP_PX = 4;

const TIME_STEPS = [1, 5, 15, 30, 60, 120, 300, 600, 900, 1800, 3600, 7200, 14_400];

/** The ride's channels, stacked on one x axis with one crosshair. */
export function StreamStack({
  streams,
  axis,
  xIsDistance,
  time,
  cursor,
  selection,
  onSelect,
}: StreamStackProps) {
  const plots = useRef(new Map<string, uPlot>());
  const readouts = useRef(new Map<string, HTMLElement>());
  const { hidden, stopSeconds } = axis;

  const data = useMemo(
    () =>
      new Map(
        streams.map((s) => [
          s.key,
          // Pause filler becomes null, which uPlot draws as a gap rather than the
          // flat line of held values the samples actually contain.
          [axis.x, Array.from(s.values, (v, i) => (hidden?.[i] || !Number.isFinite(v) ? null : v))],
        ]),
      ),
    [streams, axis, hidden],
  );

  const read = (s: Stream, i: number) => {
    const v = data.get(s.key)![1][i];
    return v == null ? "–" : v.toFixed(s.digits ?? 0);
  };

  // Written straight to the DOM. The map moves this cursor too, and then the
  // charts' crosshair has to follow, without answering back.
  const following = useRef(false);
  useEffect(
    () =>
      cursor.subscribe((i) => {
        for (const s of streams) {
          const node = readouts.current.get(s.key);
          if (!node) continue;
          const stopped = i !== null && hidden?.[i] ? stopSeconds?.[i] : undefined;
          node.textContent =
            i === null ? "–" : stopped ? `stopped ${formatStop(stopped)}` : read(s, i);
        }
        const plot = plots.current.get(streams[0]?.key);
        if (!plot || (plot.cursor.idx ?? null) === i) return;
        following.current = true;
        plot.setCursor(
          i === null ? { left: -10, top: -10 } : { left: plot.valToPos(axis.x[i], "x"), top: 10 },
        );
        following.current = false;
      }),
    // `read` only depends on what is listed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cursor, streams, data, axis],
  );

  // Every chart shows the selection, whichever one it was dragged on.
  const showSelection = (plot: uPlot) => {
    if (!selection) {
      // No height either, or its two edges still draw a line.
      plot.setSelect({ left: 0, width: 0, top: 0, height: 0 }, false);
      return;
    }
    const left = plot.valToPos(axis.x[selection.from], "x");
    const right = plot.valToPos(axis.x[selection.to], "x");
    plot.setSelect(
      { left, width: right - left, top: 0, height: plot.bbox.height / devicePixelRatio },
      false,
    );
  };
  useEffect(() => {
    plots.current.forEach(showSelection);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, axis]);

  const tooltip = (i: number): Tip => {
    const stopped = hidden?.[i] ? stopSeconds?.[i] : undefined;
    const at = clock(time[i]);
    return {
      head: xIsDistance ? `${(axis.x[i] / 1000).toFixed(2)} km · ${at}` : at,
      rows: stopped
        ? [{ label: "Stopped", value: formatStop(stopped) }]
        : streams.map((s) => ({
            label: s.label,
            value: `${read(s, i)} ${s.unit}`,
            color: s.color,
          })),
    };
  };

  return (
    <div className="stack" style={{ gap: 4 }}>
      {streams.map((s, k) => {
        const last = k === streams.length - 1;
        return (
          <div key={s.key}>
            <div className="stream-label">
              <span aria-hidden className="dot" style={{ background: `var(${s.color})` }} />
              {s.label}
              <b
                ref={(node) => {
                  if (node) readouts.current.set(s.key, node);
                  return () => void readouts.current.delete(s.key);
                }}
              >
                –
              </b>
              <span className="faint">{s.unit}</span>
            </div>
            <Chart
              // The axis and the reference line are part of what the chart is, not
              // data to swap in.
              key={`${xIsDistance ? "distance" : "time"} ${s.reference?.value ?? ""}`}
              data={data.get(s.key)!}
              series={[{ color: s.color, kind: s.fill ? "area" : "line", width: s.fill ? 1.5 : 1.25 }]}
              height={s.height + (last ? 26 : 0)}
              label={`${s.label} over the ride`}
              hideXAxis={!last}
              syncKey="ride"
              xFormat={(v) =>
                xIsDistance ? String(+(v / 1000).toFixed(1)) : shortClock(axis.toRiding(v))
              }
              yRange={
                s.reference
                  ? (min, max) => [
                      Math.min(min, s.reference!.value - 20),
                      Math.max(max, s.reference!.value + 8),
                    ]
                  : s.fromZero
                    ? (_min, max) => [-0.08 * max, 1.05 * max || 1]
                    : undefined
              }
              tooltip={k === 0 ? tooltip : undefined}
              onCursor={
                k === 0
                  ? (i) => {
                      if (!following.current) cursor.set(i);
                    }
                  : undefined
              }
              onSelect={(from, to) => {
                const a = firstAtOrAfter(axis.x, from);
                const b = firstAtOrAfter(axis.x, to);
                if (b > a) onSelect({ from: a, to: Math.min(b, axis.x.length - 1) });
              }}
              onReady={(plot) => {
                plots.current.set(s.key, plot);
                showSelection(plot);
              }}
              options={(o) => {
                if (!xIsDistance) o.axes![0].incrs = TIME_STEPS;
                o.hooks!.destroy = [() => void plots.current.delete(s.key)];
                o.hooks!.draw = [
                  (u) => {
                    drawStops(u, axis, k === 0);
                    if (s.reference) drawReference(u, s.reference);
                  },
                ];
                return o;
              }}
            />
          </div>
        );
      })}
      <div className="small faint">
        Drag across any chart to analyse a section. Hover the map or charts to scrub.
      </div>
    </div>
  );
}

function firstAtOrAfter(x: ArrayLike<number>, value: number): number {
  let lo = 0;
  let hi = x.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (x[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/** 0:45 or 1:30, hours and minutes, for the axis. */
function shortClock(seconds: number): string {
  const m = Math.max(0, Math.round(seconds / 60));
  return `${Math.floor(m / 60)}:${String(m % 60).padStart(2, "0")}`;
}

function drawReference(u: uPlot, { value, label }: { value: number; label: string }) {
  const y = u.valToPos(value, "y", true);
  const { left, top, width, height } = u.bbox;
  if (y < top || y > top + height) return;
  const { ctx } = u;
  const px = devicePixelRatio || 1;
  ctx.save();
  ctx.strokeStyle = ctx.fillStyle = cssVar("--text-secondary");
  ctx.setLineDash([6 * px, 4 * px]);
  ctx.lineWidth = 1.5 * px;
  ctx.beginPath();
  ctx.moveTo(left, y);
  ctx.lineTo(left + width, y);
  ctx.stroke();
  ctx.font = `${11 * px}px ui-sans-serif, system-ui`;
  ctx.textAlign = "left";
  ctx.textBaseline = "bottom";
  ctx.fillText(label, left + 6 * px, y - 2 * px);
  ctx.restore();
}

/** Shade each stop, and label it when there is room. */
function drawStops(u: uPlot, axis: PauseAxis, label: boolean) {
  if (axis.stops.length === 0) return;
  const { ctx } = u;
  const { top, height } = u.bbox;
  const px = devicePixelRatio || 1;
  let labelledTo = -Infinity;

  ctx.save();
  ctx.font = `${10 * px}px ui-sans-serif, system-ui`;
  ctx.textAlign = "center";
  for (const stop of axis.stops) {
    let x0 = u.valToPos(stop.x, "x", true);
    let x1 = u.valToPos(stop.x + stop.width, "x", true);
    if (stop.width === 0) {
      x0 -= (DISTANCE_STOP_PX * px) / 2;
      x1 = x0 + DISTANCE_STOP_PX * px;
    }
    ctx.fillStyle = cssVar("--border");
    ctx.fillRect(x0, top, x1 - x0, height);

    if (!label) continue;
    // Stops close together would print over each other; the band still shows,
    // and hovering it reads out the length.
    const text = formatStop(stop.seconds);
    const half = ctx.measureText(text).width / 2;
    const middle = (x0 + x1) / 2;
    if (middle - half < labelledTo + 4 * px) continue;
    ctx.fillStyle = cssVar("--text-secondary");
    ctx.fillText(text, middle, top + 10 * px);
    labelledTo = middle + half;
  }
  ctx.restore();
}
