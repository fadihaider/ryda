"use client";

import { useMemo, useState } from "react";
import { Segmented } from "@/components/ui";
import { suggestHeartRates } from "@/lib/analysis/heart";
import {
  BOUNDS,
  POSITIONS,
  SURFACES,
  saveSettings,
  type RiderSettings,
} from "@/lib/rider-settings";
import { useLibrary } from "@/lib/store/library";
import { toLocalDate } from "@/lib/store/rides";
import { pushSettingsSoon } from "@/lib/sync/settings";

/**
 * The rider's numbers, as rows of a card. Saved as they are entered.
 *
 * Mass and drag area scale estimated power nearly linearly, so this is not a
 * preferences pane — it is the difference between a believable number and a
 * decorative one.
 */
export function RiderForm({
  settings,
  onChange,
}: {
  settings: RiderSettings;
  onChange: (next: RiderSettings) => void;
}) {
  const update = (patch: Partial<RiderSettings>) => {
    const next = { ...settings, ...patch, configured: true };
    onChange(next);
    saveSettings(next);
    // To the account, once the typing stops. localStorage stays the copy this browser
    // reads — the app works signed out — but the server needs these to compute
    // estimated power for clients that carry no physics of their own.
    pushSettingsSoon(next);
  };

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
    <div>
      <NumberField
        label="Threshold HR"
        unit="bpm"
        value={settings.lthr}
        bounds={BOUNDS.lthr}
        optional
        suggestion={suggested.lthr}
        help="Your average heart rate over a hard hour. Unlocks heart-rate zones and heart-rate load, which are measured rather than estimated."
        onCommit={(lthr) => update({ lthr })}
      />
      <NumberField
        label="Max HR"
        unit="bpm"
        value={settings.maxHr}
        bounds={BOUNDS.maxHr}
        optional
        suggestion={suggested.maxHr}
        help="Used for heart-rate load. Left blank, your threshold is taken as 90% of it. A suggestion is the highest your rides show, so treat it as a floor."
        onCommit={(maxHr) => update({ maxHr })}
      />
      <NumberField
        label="Resting HR"
        unit="bpm"
        value={settings.restingHr}
        bounds={BOUNDS.restingHr}
        onCommit={(restingHr) => update({ restingHr })}
      />
      <Field
        label="Sex"
        help="The heart-rate load formula was fitted separately for men and women. Nothing else uses this."
      >
        <Segmented
          label="Sex"
          options={[
            { value: "M", label: "Male" },
            { value: "F", label: "Female" },
          ]}
          value={settings.sex}
          onChange={(sex) => update({ sex })}
        />
      </Field>
      <NumberField
        label="Rider weight"
        unit="kg"
        value={settings.riderKg}
        bounds={BOUNDS.riderKg}
        onCommit={(riderKg) => update({ riderKg })}
      />
      <NumberField
        label="Bike + kit weight"
        unit="kg"
        value={settings.bikeKg}
        bounds={BOUNDS.bikeKg}
        step={0.5}
        help="Power is modelled, so weight and position scale it directly. They matter more than anything else here."
        onCommit={(bikeKg) => update({ bikeKg })}
      />
      <NumberField
        label="Threshold power"
        unit="W"
        value={settings.ftp}
        bounds={BOUNDS.ftp}
        onCommit={(ftp) => update({ ftp })}
      />
      <Field label="Riding position" help={POSITIONS.find((p) => p.id === settings.positionId)?.hint}>
        <Segmented
          label="Riding position"
          options={POSITIONS.map((p) => ({ value: p.id, label: p.label }))}
          value={settings.positionId}
          onChange={(positionId) => update({ positionId })}
        />
      </Field>
      <Field label="Tyres">
        <Segmented
          label="Tyres"
          options={SURFACES.map((s) => ({ value: s.id, label: s.label.replace(/ tyres$/, "") }))}
          value={settings.surfaceId}
          onChange={(surfaceId) => update({ surfaceId })}
        />
      </Field>
    </div>
  );
}

function Field({
  label,
  help,
  children,
}: {
  label: string;
  help?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="field">
      <span style={{ fontWeight: 500 }}>{label}</span>
      <div className="row">{children}</div>
      {help ? <div className="help">{help}</div> : null}
    </div>
  );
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
function NumberField({
  label,
  unit,
  help,
  value,
  bounds: [min, max],
  step,
  optional = false,
  suggestion = null,
  onCommit,
}: {
  label: string;
  unit: string;
  help?: string;
  value: number;
  bounds: readonly [number, number];
  step?: number;
  optional?: boolean;
  /** Offered, never applied by itself. */
  suggestion?: number | null;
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
    <Field label={label} help={help}>
      <input
        type="number"
        aria-label={label}
        min={min}
        max={max}
        step={step}
        placeholder="not set"
        value={draft ?? (value > 0 ? String(value) : "")}
        onChange={(e) => {
          setDraft(e.target.value);
          commit(e.target.value, false);
        }}
        onBlur={(e) => commit(e.target.value, true)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
        }}
        style={{ width: 90 }}
      />
      <span className="muted small">{unit}</span>
      {suggestion !== null && suggestion !== value ? (
        <button type="button" className="btn small" onClick={() => onCommit(suggestion)}>
          Use {suggestion} from your rides
        </button>
      ) : null}
    </Field>
  );
}
