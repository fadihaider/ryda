"use client";

import { useEffect, useRef, useState } from "react";
import { RiderForm } from "@/components/rider/rider-form";
import type { RiderSettings } from "@/lib/rider-settings";

/**
 * The rider's numbers, one click from the ride they scale, so it's obvious
 * where to go when a reading looks wrong. The same form is on the settings page.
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

  return (
    <div ref={rootRef} className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        // Unset mass is the single largest source of wrong watts, so it takes
        // the accent until it's dealt with.
        className={settings.configured ? "btn" : "btn primary"}
      >
        {settings.configured
          ? `${settings.riderKg + settings.bikeKg} kg · ${settings.ftp} W`
          : "Set your weight"}
      </button>
      {open ? (
        <div
          className="card fixed inset-x-4 top-16 z-20 max-h-[calc(100dvh-5rem)] overflow-y-auto sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2 sm:w-[520px]"
          style={{ boxShadow: "0 6px 20px rgba(0, 0, 0, 0.3)", borderColor: "var(--border-strong)" }}
        >
          <h2>
            Rider
            <span className="spacer" />
            {/* On a phone the panel covers the button that opened it. */}
            <button className="btn ghost small" onClick={() => setOpen(false)}>
              Close ✕
            </button>
          </h2>
          {settings.configured ? null : (
            <div className="notice">
              Until you set these, power is modelled against a default 75 kg rider, so every
              wattage on screen is a guess about someone else.
            </div>
          )}
          <RiderForm settings={settings} onChange={onChange} />
        </div>
      ) : null}
    </div>
  );
}
