/** The pieces every screen is built from. Their looks are in globals.css. */

import type { ZoneSlice } from "@/lib/analysis/zones";
import { HEART_RATE_ZONES } from "@/lib/analysis/zones";
import type { LoadSource } from "@/lib/analysis/metrics";
import { hours } from "@/lib/format";

/** A screen: its header and cards, evenly spaced. */
export function Page({
  children,
  style,
}: {
  children: React.ReactNode;
  style?: React.CSSProperties;
}) {
  return (
    <div className="stack" style={style}>
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  sub,
  below = false,
  children,
}: {
  title: React.ReactNode;
  /** The quiet line that goes with the title. */
  sub?: React.ReactNode;
  /** Put `sub` under the title, for pages about one ride, route or segment. */
  below?: boolean;
  /** Controls, at the right. */
  children?: React.ReactNode;
}) {
  return (
    <div className="topbar">
      {below ? (
        <div className="min-w-0">
          <h1>{title}</h1>
          {sub ? <div className="sub small">{sub}</div> : null}
        </div>
      ) : (
        <>
          <h1>{title}</h1>
          {sub ? <span className="sub">{sub}</span> : null}
        </>
      )}
      {children ? (
        <>
          <span className="spacer" />
          {children}
        </>
      ) : null}
    </div>
  );
}

export function Card({
  title,
  hint,
  aside,
  note,
  flush = false,
  className = "",
  children,
}: {
  title?: React.ReactNode;
  /** A few quiet words beside the title. */
  hint?: React.ReactNode;
  /** Controls, at the right of the title. */
  aside?: React.ReactNode;
  /** What the figures mean, or how far to trust them. */
  note?: React.ReactNode;
  /** No padding, for a card that is one table. */
  flush?: boolean;
  className?: string;
  children?: React.ReactNode;
}) {
  return (
    <section className={`card ${flush ? "flush" : ""} ${className}`}>
      {title !== undefined ? (
        <h2>
          {title}
          {hint ? <span className="hint">{hint}</span> : null}
          {aside ? (
            <>
              <span className="spacer" />
              {aside}
            </>
          ) : null}
        </h2>
      ) : null}
      {children}
      {note ? <div className="note">{note}</div> : null}
    </section>
  );
}

/** Wrap `Tile`s in this. */
export function Tiles({ children }: { children: React.ReactNode }) {
  return <div className="tiles">{children}</div>;
}

export function Tile({
  label,
  value,
  unit,
  sub,
  title,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  sub?: React.ReactNode;
  /** The long explanation, on hover. */
  title?: string;
}) {
  return (
    <div className="tile" title={title}>
      <div className="k">{label}</div>
      <div className="v">
        {value}
        {unit ? <span className="u">{unit}</span> : null}
      </div>
      {sub !== undefined ? <div className="s">{sub}</div> : null}
    </div>
  );
}

export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  /** What is being chosen, for screen readers. */
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <span role="group" aria-label={label} className="seg">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={value === o.value ? "on" : ""}
        >
          {o.label}
        </button>
      ))}
    </span>
  );
}

/** One line of a chart's legend, with its latest value when there is one. */
export function LegendItem({
  color,
  label,
  mark = "line",
  children,
}: {
  /** CSS custom property, e.g. "--ch-hr". */
  color: string;
  label: string;
  /** How it is drawn: a line, a dashed line, or an area or bar. */
  mark?: "line" | "dashed" | "dot";
  children?: React.ReactNode;
}) {
  return (
    <span>
      <i className={mark} style={{ color: `var(${color})` }} />
      {label}
      {children !== undefined ? (
        <b className="num" style={{ color: "var(--text-primary)" }}>
          {children}
        </b>
      ) : null}
    </span>
  );
}

/** A table heading that sorts by its column. The arrow is the current order. */
export function SortHeader({
  label,
  order,
  numeric = true,
  onSort,
}: {
  label: string;
  /** Null when the table is sorted by another column. */
  order: "asc" | "desc" | null;
  numeric?: boolean;
  onSort: () => void;
}) {
  return (
    <th
      className={`sortable ${numeric ? "num" : ""}`}
      aria-sort={order === null ? undefined : order === "asc" ? "ascending" : "descending"}
    >
      <button type="button" onClick={onSort}>
        {label}
        {order ? <span aria-hidden> {order === "asc" ? "↑" : "↓"}</span> : null}
      </button>
    </th>
  );
}

/** What a screen or card says in place of its figures. */
export function Empty({ children }: { children: React.ReactNode }) {
  return <div className="empty">{children}</div>;
}

/** Shown while stored figures are being re-derived, so mixed ones are not trusted. */
export function UpdatingNote({ updating }: { updating: { done: number; total: number } | null }) {
  if (!updating) return null;
  return (
    <div role="status" className="notice" style={{ margin: 0 }}>
      Updating figures for your current settings, {updating.done} of {updating.total}…
    </div>
  );
}

/** Time in each zone: name, bar, time, share. Bars scale to the busiest zone. */
export function ZoneBars({ slices }: { slices: ZoneSlice[] }) {
  const peak = Math.max(...slices.map((s) => s.fraction), 0.0001);
  return (
    <div>
      {slices.map((s) => (
        <div className="zrow" key={s.index} title={`${s.name}: ${s.purpose}, ${s.range}`}>
          <span className="muted truncate">
            Z{s.index} {s.name}{" "}
            <span className="faint small">{s.range.replace(/ \w+$/, "")}</span>
          </span>
          <div
            className="bar"
            style={{ width: `${(s.fraction / peak) * 100}%`, background: `var(${s.token})` }}
          />
          <span className="num small text-right">
            {s.seconds > 0 && s.seconds < 60 ? `${Math.round(s.seconds)}s` : hours(s.seconds)}
          </span>
          <span className="num small faint text-right">{Math.round(s.fraction * 100)}%</span>
        </div>
      ))}
    </div>
  );
}

/** Time in heart-rate zones as one thin bar, for a table row. */
export function ZoneStrip({ seconds }: { seconds: number[] | null | undefined }) {
  const total = seconds?.reduce((a, b) => a + b, 0) ?? 0;
  if (!seconds || total === 0) return <span className="faint">–</span>;
  const text = seconds.map((s, i) => `Z${i + 1} ${Math.round((s / total) * 100)}%`).join("  ");
  return (
    <div className="zonebar" role="img" aria-label={text} title={text} style={{ width: 80, height: 6 }}>
      {seconds.map((s, i) =>
        s > 0 ? (
          <div key={i} style={{ flex: s, background: `var(${HEART_RATE_ZONES[i].token})` }} />
        ) : null,
      )}
    </div>
  );
}

/** A ride's training load. "~" marks one modelled from power. */
export function Load({
  ride,
}: {
  ride: { load: number; loadSource?: LoadSource; hasMeasuredPower: boolean };
}) {
  const modelled = ride.loadSource === "power" && !ride.hasMeasuredPower;
  return (
    <span
      title={
        ride.loadSource === "heart-rate"
          ? "From heart rate"
          : modelled
            ? "From estimated power"
            : "From power"
      }
    >
      {Math.round(ride.load)}
      {modelled ? <span className="faint">~</span> : null}
    </span>
  );
}
