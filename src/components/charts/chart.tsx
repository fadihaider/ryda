"use client";

import { useEffect, useRef } from "react";
import uPlot from "uplot";
import { cssVar, useTheme } from "@/lib/theme";
import "uplot/dist/uPlot.min.css";

const DAY = 86_400;
const FONT = "11px ui-sans-serif, system-ui, sans-serif";

export interface TipRow {
  label: string;
  value: string;
  /** CSS custom property, e.g. "--ch-hr". */
  color?: string;
}

export interface Tip {
  head: string;
  rows: TipRow[];
}

export interface ChartSeries {
  /** CSS custom property, e.g. "--ch-hr". */
  color: string;
  /**
   * line: a plain line. area: a line over a faint fill down to zero or the
   * bottom. bars: bars from zero. stack: one part of a stacked bar; they are
   * drawn over each other in series order, so pass running totals, tallest
   * first. points: unconnected dots.
   * linked: dots joined by a line, for a handful of attempts.
   */
  kind?: "line" | "area" | "bars" | "stack" | "points" | "linked";
  width?: number;
  dashed?: boolean;
  /** Join the line across nulls. */
  spanGaps?: boolean;
}

export interface ChartProps {
  /** x, then one array per series. Keep it stable between renders. */
  data: (ArrayLike<number> | ArrayLike<number | null>)[];
  series: ChartSeries[];
  height: number;
  /** What the chart shows, for screen readers. */
  label: string;
  /** x is epoch seconds on a calendar axis. See `dayX`. */
  xTime?: boolean;
  xFormat?: (value: number) => string;
  yFormat?: (value: number) => string;
  /** Given the data's extent, the axis extent. */
  yRange?: (min: number, max: number) => [number, number];
  /** Written up the side of the y axis. */
  yLabel?: string;
  hideXAxis?: boolean;
  /** Charts with the same key share one crosshair. */
  syncKey?: string;
  tooltip?: (index: number) => Tip | null;
  onCursor?: (index: number | null) => void;
  /** Lets the rider drag out a range; gets its first and last x value. */
  onSelect?: (from: number, to: number) => void;
  /** Called with the plot when it is made and after it is resized. */
  onReady?: (plot: uPlot) => void;
  /** Last word on uPlot's own options, for a chart that needs more. */
  options?: (options: uPlot.Options) => uPlot.Options;
}

/** Epoch seconds of a local calendar day, for a time axis. */
export const dayX = (localDate: string) => Date.parse(`${localDate.slice(0, 10)}T00:00:00`) / 1000;

/** For bars, which must start at zero. */
export const fromZero = (_min: number, max: number): [number, number] => [0, max * 1.05 || 1];

/** The one uPlot wrapper: the app's axes and colours, and a tooltip at the crosshair. */
export function Chart(props: ChartProps) {
  const { data, series, height, label, xTime, hideXAxis, syncKey, yLabel } = props;
  const hostRef = useRef<HTMLDivElement>(null);
  const tipRef = useRef<HTMLDivElement>(null);
  const plotRef = useRef<uPlot | null>(null);
  const theme = useTheme();

  // Callbacks and formats are read when they are needed, so a new closure on
  // every render does not rebuild the chart.
  const latest = useRef(props);
  useEffect(() => {
    latest.current = props;
  });

  const shape = JSON.stringify(series);
  const selectable = props.onSelect !== undefined;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const first = latest.current;

    const axis: uPlot.Axis = {
      stroke: cssVar("--text-secondary"),
      grid: { stroke: cssVar("--grid"), width: 1 },
      ticks: { stroke: cssVar("--axis"), width: 1, size: 4 },
      font: FONT,
    };
    // Dots and bars reach past their own x, so they need room at either end.
    const wide = first.series.some((s) => s.kind && !["line", "area"].includes(s.kind));

    let options: uPlot.Options = {
      width: host.clientWidth || 600,
      height,
      padding: [6, xTime ? 14 : 8, 0, 0],
      legend: { show: false },
      scales: {
        x: {
          time: !!xTime,
          range: xTime
            ? (u, min, max) => {
                // uPlot has already stretched a single day to years; go back to the day.
                const days = u.data[0];
                if (days.length === 1) min = max = days[0];
                const by = wide || min === max ? Math.max(3 * DAY, (max - min) * 0.02) : 0;
                return [min - by, max + by];
              }
            : undefined,
        },
        y: {
          range: first.yRange
            ? (_u, min, max) => (min == null ? [0, 1] : latest.current.yRange!(min, max))
            : undefined,
        },
      },
      series: [{}, ...first.series.map(toSeries)],
      cursor: {
        sync: syncKey ? { key: syncKey, setSeries: false } : undefined,
        drag: { x: selectable, y: false, setScale: false, dist: 3 },
        points: { size: 8, width: 2, stroke: cssVar("--surface-1") },
        y: false,
      },
      axes: [
        {
          ...axis,
          show: !hideXAxis,
          size: hideXAxis ? 0 : 26,
          ...(xTime ? CALENDAR : {}),
          ...(first.xFormat
            ? { values: (_u, splits) => splits.map((v) => latest.current.xFormat!(v)) }
            : {}),
        },
        {
          ...axis,
          size: 44,
          label: yLabel,
          labelSize: yLabel ? 14 : 0,
          labelFont: FONT,
          ...(first.yFormat
            ? { values: (_u, splits) => splits.map((v) => latest.current.yFormat!(v)) }
            : {}),
        },
      ],
      hooks: {
        setCursor: [
          (u) => {
            latest.current.onCursor?.(u.cursor.idx ?? null);
            showTip(u, host, tipRef.current, latest.current.tooltip);
          },
        ],
        setSelect: [
          (u) => {
            const { left, width } = u.select;
            if (width < 3) return;
            latest.current.onSelect?.(u.posToVal(left, "x"), u.posToVal(left + width, "x"));
          },
        ],
        ready: [(u) => latest.current.onReady?.(u)],
      },
    };
    if (first.options) options = first.options(options);

    const plot = new uPlot(options, first.data as uPlot.AlignedData, host);
    plotRef.current = plot;
    const resize = new ResizeObserver(() => {
      if (host.clientWidth === 0 || host.clientWidth === plot.width) return;
      plot.setSize({ width: host.clientWidth, height });
      latest.current.onReady?.(plot);
    });
    resize.observe(host);
    return () => {
      resize.disconnect();
      plot.destroy();
      plotRef.current = null;
    };
  }, [theme, shape, height, xTime, hideXAxis, syncKey, selectable, yLabel]);

  // The chart above was made with the data of its first render.
  const drawn = useRef(data);
  useEffect(() => {
    if (drawn.current === data) return;
    drawn.current = data;
    plotRef.current?.setData(data as uPlot.AlignedData);
  }, [data]);

  return (
    <div className="chart-host" ref={hostRef} role="img" aria-label={label} style={{ height }}>
      <div className="tip" ref={tipRef} style={{ display: "none" }} />
    </div>
  );
}

function toSeries(s: ChartSeries): uPlot.Series {
  const color = cssVar(s.color);
  const base: uPlot.Series = { stroke: color, spanGaps: s.spanGaps };
  const dots = { show: true, size: 8, fill: color, stroke: color };
  switch (s.kind ?? "line") {
    case "bars":
    case "stack":
      return {
        ...base,
        fill: color,
        // A hairline of card between the parts of a stack.
        stroke: s.kind === "stack" ? cssVar("--surface-1") : color,
        width: s.kind === "stack" ? 1 : 0,
        points: { show: false },
        paths: uPlot.paths.bars!({ size: [0.7, s.width ?? 18], radius: s.kind === "stack" ? 0 : 0.2 }),
      };
    case "points":
      return {
        ...base,
        width: 0,
        paths: () => null,
        points: { ...dots, size: 6, fill: `${color}99`, stroke: `${color}00` },
      };
    case "linked":
      return { ...base, width: s.width ?? 1.5, points: dots };
    default:
      return {
        ...base,
        width: s.width ?? 1.5,
        dash: s.dashed ? [4, 4] : undefined,
        fill: s.kind === "area" ? `${color}33` : undefined,
        points: { show: false },
      };
  }
}

/** Ticks on whole days and up, named the way the rest of the app writes dates. */
const CALENDAR: uPlot.Axis = {
  incrs: [1, 2, 7, 14, 30, 91, 182, 365].map((d) => d * DAY),
  values: (_u, splits) => {
    const step = splits.length > 1 ? splits[1] - splits[0] : DAY;
    return splits.map((t) => {
      const d = new Date(t * 1000);
      return d.toLocaleDateString(
        "en-GB",
        step < 25 * DAY
          ? { day: "numeric", month: "short" }
          : // January stands for the year it starts.
            step >= 300 * DAY || d.getMonth() === 0
            ? { year: "numeric" }
            : { month: "short" },
      );
    });
  },
};

/** Built from text nodes: ride and segment names come from outside the app. */
function showTip(
  u: uPlot,
  host: HTMLElement,
  tip: HTMLElement | null,
  tooltip: ChartProps["tooltip"],
) {
  if (!tip) return;
  const { idx, left, top } = u.cursor;
  const content = tooltip && idx != null && left != null && left >= 0 ? tooltip(idx) : null;
  if (!content) {
    tip.style.display = "none";
    return;
  }
  const element = (className: string, text = "") => {
    const el = document.createElement("div");
    el.className = className;
    el.textContent = text;
    return el;
  };
  tip.replaceChildren(
    element("t-h", content.head),
    ...content.rows.map((r) => {
      const row = element("t-r");
      if (r.color) {
        const dot = element("dot");
        dot.style.background = `var(${r.color})`;
        row.append(dot);
      }
      const value = document.createElement("b");
      value.textContent = r.value;
      row.append(r.label, value);
      return row;
    }),
  );
  tip.style.display = "block";
  // To the right of the crosshair, or to its left where that would run off.
  const x = left! + u.over.offsetLeft;
  const right = x + 14 + tip.offsetWidth <= host.clientWidth;
  tip.style.left = `${Math.max(0, right ? x + 14 : x - tip.offsetWidth - 14)}px`;
  tip.style.top = `${Math.max(0, (top ?? 0) + u.over.offsetTop - 20)}px`;
}
