"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { suggestHeartRates } from "@/lib/analysis/heart";
import { useLibrary } from "@/lib/store/library";
import { toLocalDate } from "@/lib/store/rides";
import {
  BOUNDS,
  POSITIONS,
  SURFACES,
  saveSettings,
  type RiderSettings,
} from "@/lib/rider-settings";
import { pushSettingsSoon } from "@/lib/sync/settings";

/**
 * Calibration controls.
 *
 * Mass and drag area scale estimated power nearly linearly, so this is not a
 * preferences pane — it is the difference between a believable number and a
 * decorative one. Kept one click from the ride so it's obvious when a reading
 * looks wrong.
 */
export function RiderSettingsPanel({
  settings,
  onChange,
}: {
  settings: RiderSettings;
  onChange: (next: RiderSettings) => void;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const update = (patch: Partial<RiderSettings>) => {
    const next = { ...settings, ...patch, configured: true };
    onChange(next);
    saveSettings(next);
    // To the account, once the typing stops. localStorage stays the copy this browser
    // reads — the app works signed out — but the server needs these to compute
    // estimated power for clients that carry no physics of their own.
    pushSettingsSoon(next);
  };

  const totalKg = settings.riderKg + settings.bikeKg;

  const { rides } = useLibrary();
  const suggested = useMemo(
    () =>
      suggestHeartRates(
        (rides ?? []).flatMap((r) =>
          r.details ? [{ localDate: r.localDate, peakHr: r.details.peakHr }] : [],
        ),
        toLocalDate(new Date().toISOString()),
      ),
    [rides],
  );

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className={[
          "rounded-md border px-3 py-1.5 text-[12px] font-medium transition-colors",
          settings.configured
            ? "border-hairline bg-surface-2 text-ink hover:bg-surface-3"
            : // Unset mass is the single largest source of wrong watts, so it
              // gets the brand colour until it's dealt with.
              "border-[var(--brand)] bg-[var(--brand)] text-[var(--brand-contrast)]",
        ].join(" ")}
      >
        {settings.configured ? `${totalKg} kg · ${settings.ftp} W` : "Set your weight"}
      </button>

      {open ? (
        <div className="fixed inset-x-4 top-16 z-20 max-h-[calc(100dvh-5rem)] overflow-y-auto rounded-xl border border-hairline bg-surface-1 p-4 shadow-[var(--shadow-pop)] sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:max-h-[calc(100dvh-8rem)] sm:w-[300px]">
          <p className="text-[12px] leading-relaxed text-ink-secondary">
            {settings.configured
              ? "Power is modelled, so these values scale it directly. Mass and position matter more than anything else here."
              : "Until you set these, power is modelled against a default 75 kg rider — so every wattage on screen is a guess about someone else."}
          </p>

          <div className="mt-4 space-y-3.5">
            <Field label="Rider" unit="kg">
              <NumberInput
                value={settings.riderKg}
                bounds={BOUNDS.riderKg}
                onCommit={(riderKg) => update({ riderKg })}
              />
            </Field>

            <Field label="Bike + kit" unit="kg">
              <NumberInput
                value={settings.bikeKg}
                bounds={BOUNDS.bikeKg}
                step={0.5}
                onCommit={(bikeKg) => update({ bikeKg })}
              />
            </Field>

            <Field label="Threshold" unit="W">
              <NumberInput
                value={settings.ftp}
                bounds={BOUNDS.ftp}
                onCommit={(ftp) => update({ ftp })}
              />
            </Field>

            <Field label="Threshold HR" unit="bpm">
              <NumberInput
                value={settings.lthr}
                bounds={BOUNDS.lthr}
                optional
                onCommit={(lthr) => update({ lthr })}
              />
            </Field>
            <Suggestion
              bpm={suggested.lthr}
              current={settings.lthr}
              onUse={(lthr) => update({ lthr })}
            />
            <p className="-mt-1 text-[11px] leading-relaxed text-ink-muted">
              Your average heart rate over a hard hour. Unlocks heart-rate zones,
              which are measured rather than estimated, so on a bike with no power
              meter they are the more trustworthy half of this screen.
            </p>

            <Field label="Maximum HR" unit="bpm">
              <NumberInput
                value={settings.maxHr}
                bounds={BOUNDS.maxHr}
                optional
                onCommit={(maxHr) => update({ maxHr })}
              />
            </Field>
            <Suggestion
              bpm={suggested.maxHr}
              current={settings.maxHr}
              onUse={(maxHr) => update({ maxHr })}
            />
            <p className="-mt-1 text-[11px] leading-relaxed text-ink-muted">
              Used for heart-rate load. Left blank, your threshold is taken as 90%
              of it. A suggestion is the highest your rides show, so treat it as a
              floor.
            </p>

            <Field label="Resting HR" unit="bpm">
              <NumberInput
                value={settings.restingHr}
                bounds={BOUNDS.restingHr}
                onCommit={(restingHr) => update({ restingHr })}
              />
            </Field>

            <div>
              <div className="text-[12px] text-ink-secondary">Heart-rate load formula</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {(
                  [
                    ["M", "Male"],
                    ["F", "Female"],
                  ] as const
                ).map(([sex, label]) => (
                  <button
                    key={sex}
                    onClick={() => update({ sex })}
                    aria-pressed={settings.sex === sex}
                    className={choice(settings.sex === sex)}
                  >
                    {label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] leading-relaxed text-ink-muted">
                The formula was fitted separately for men and women. Nothing else
                uses this.
              </p>
            </div>

            <div>
              <div className="text-[12px] text-ink-secondary">Riding position</div>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                {POSITIONS.map((p) => (
                  <button
                    key={p.id}
                    onClick={() => update({ positionId: p.id })}
                    title={p.hint}
                    aria-pressed={settings.positionId === p.id}
                    className={choice(settings.positionId === p.id)}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <div className="text-[12px] text-ink-secondary">Tyres</div>
              <div className="mt-1.5 flex flex-col gap-1.5">
                {SURFACES.map((s) => (
                  <button
                    key={s.id}
                    onClick={() => update({ surfaceId: s.id })}
                    aria-pressed={settings.surfaceId === s.id}
                    className={`${choice(settings.surfaceId === s.id)} text-left`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Field({
  label,
  unit,
  children,
}: {
  label: string;
  unit: string;
  children: React.ReactNode;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className="text-[12px] text-ink-secondary">{label}</span>
      <span className="flex items-center gap-1.5">
        {children}
        <span className="w-6 text-[11px] text-ink-muted">{unit}</span>
      </span>
    </label>
  );
}

function choice(selected: boolean): string {
  return [
    "rounded-md border px-2 py-1.5 text-[12px] transition-colors",
    selected
      ? "border-[var(--brand)] bg-surface-2 text-ink"
      : "border-hairline bg-surface-2 text-ink-muted hover:text-ink-secondary",
  ].join(" ");
}

/**
 * A number the rider types.
 *
 * What is being typed is held here as text and the setting is only written
 * once it is a usable value: as soon as it is within bounds, or on leaving the
 * field. Writing every keystroke stored "1" on the way to "105" and recomputed
 * the ride with a 1 kg rider. An unusable entry is dropped on leaving, and an
 * optional field may be emptied, which means unset.
 */
function NumberInput({
  value,
  bounds: [min, max],
  step,
  optional = false,
  onCommit,
}: {
  value: number;
  bounds: readonly [number, number];
  step?: number;
  optional?: boolean;
  onCommit: (value: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (text: string, leaving: boolean) => {
    const n = text.trim() === "" ? (optional && leaving ? 0 : NaN) : Number(text);
    const usable = (n >= min && n <= max) || (optional && leaving && n === 0);
    if (usable && n !== value) onCommit(n);
    if (leaving) setDraft(null);
  };

  return (
    <input
      type="number"
      min={min}
      max={max}
      step={step}
      placeholder="—"
      value={draft ?? (value > 0 ? String(value) : "")}
      onChange={(e) => {
        setDraft(e.target.value);
        commit(e.target.value, false);
      }}
      onBlur={(e) => commit(e.target.value, true)}
      onKeyDown={(e) => {
        if (e.key === "Enter") e.currentTarget.blur();
      }}
      className="w-20 rounded-md border border-hairline bg-surface-2 px-2 py-1 text-right text-[13px] text-ink tabular-nums"
    />
  );
}

/** Offered, never applied by itself. */
function Suggestion({
  bpm,
  current,
  onUse,
}: {
  bpm: number | null;
  current: number;
  onUse: (bpm: number) => void;
}) {
  if (bpm === null || bpm === current) return null;
  return (
    <div className="-mt-1.5 flex items-center justify-end gap-2 text-[11px] text-ink-muted">
      Your rides suggest {bpm} bpm
      <button
        onClick={() => onUse(bpm)}
        className="rounded-md border border-hairline bg-surface-2 px-2 py-0.5 font-medium text-ink hover:bg-surface-3"
      >
        Use it
      </button>
    </div>
  );
}
