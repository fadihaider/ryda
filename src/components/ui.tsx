/** The pieces every season-wide screen is laid out with. */

export function Page({ children }: { children: React.ReactNode }) {
  return <div className="mx-auto w-full max-w-[1100px] px-6 py-8">{children}</div>;
}

export function PageHeader({
  title,
  children,
  aside,
}: {
  title: string;
  /** The line under the title. */
  children?: React.ReactNode;
  aside?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 pb-5">
      <div>
        <h1 className="text-xl font-medium tracking-tight text-ink">{title}</h1>
        {children ? <p className="mt-1 text-[13px] text-ink-muted">{children}</p> : null}
      </div>
      {aside}
    </div>
  );
}

/** A chart or table with its title. The body is unpadded, so either can bleed. */
export function Panel({
  title,
  aside,
  note,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  /** What the figures mean, or how far to trust them. */
  note?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-xl border border-hairline bg-surface-1">
      <div className="flex min-h-[49px] flex-wrap items-center justify-between gap-2 border-b border-hairline px-4 py-2.5">
        <h2 className="text-[12px] font-medium text-ink-secondary">{title}</h2>
        {aside}
      </div>
      {children}
      {note ? (
        <p className="border-t border-hairline px-4 py-3 text-[12px] leading-relaxed text-ink-muted">
          {note}
        </p>
      ) : null}
    </section>
  );
}

/** Wrap `Stat`s in this. Set the column count with `className`. */
export function Stats({ className, children }: { className: string; children: React.ReactNode }) {
  return (
    <div
      className={`grid gap-px overflow-hidden rounded-xl border border-hairline bg-[var(--line-hairline)] ${className}`}
    >
      {children}
    </div>
  );
}

export function Stat({
  label,
  value,
  unit,
  hint,
}: {
  label: string;
  value: React.ReactNode;
  unit?: string;
  hint?: string;
}) {
  return (
    <div className="bg-surface-1 px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-ink-muted">{label}</div>
      <div className="mt-1 flex items-baseline gap-1">
        <span className="figure-hero text-[22px] text-ink">{value}</span>
        {unit ? <span className="text-[12px] text-ink-muted">{unit}</span> : null}
      </div>
      {hint ? <div className="mt-0.5 truncate text-[11px] text-ink-muted">{hint}</div> : null}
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
    <div
      role="group"
      aria-label={label}
      className="inline-flex rounded-lg border border-hairline bg-surface-2 p-0.5"
    >
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className={[
            "rounded-md px-2.5 py-1 text-[12px] font-medium transition-colors",
            value === o.value
              ? "bg-surface-1 text-ink shadow-[var(--shadow-card)]"
              : "text-ink-muted hover:text-ink-secondary",
          ].join(" ")}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** A coloured mark, its name and its value: a legend that is also a readout. */
export function Key({
  color,
  label,
  children,
}: {
  /** CSS custom property, e.g. "--ch-hr". */
  color?: string;
  label: string;
  children?: React.ReactNode;
}) {
  return (
    <span className="flex items-center gap-1.5 text-[12px] text-ink-secondary">
      {color ? (
        <span aria-hidden className="size-2 rounded-full" style={{ background: `var(${color})` }} />
      ) : null}
      {label}
      {children !== undefined ? (
        <strong className="font-semibold tabular-nums text-ink">{children}</strong>
      ) : null}
    </span>
  );
}

/** Shown while stored figures are being re-derived, so mixed ones are not trusted. */
export function UpdatingNote({ updating }: { updating: { done: number; total: number } | null }) {
  if (!updating) return null;
  return (
    <p role="status" className="pb-4 text-[12px] text-ink-muted">
      Updating figures for your current settings, {updating.done} of {updating.total}…
    </p>
  );
}
