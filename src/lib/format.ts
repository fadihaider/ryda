/** Figures as the app writes them. Metric, and dates in day-month order. */

/** 3:07:42 or 7:42. */
export function clock(seconds: number): string {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const mm = Math.floor((s % 3600) / 60);
  const ss = String(s % 60).padStart(2, "0");
  return h > 0 ? `${h}:${String(mm).padStart(2, "0")}:${ss}` : `${mm}:${ss}`;
}

/** 3h 07m or 7m. For totals, where seconds are noise. */
export function hours(seconds: number): string {
  const m = Math.max(0, Math.round(seconds / 60));
  return m >= 60 ? `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m` : `${m}m`;
}

export function km(metres: number, places = 1): string {
  return (metres / 1000).toFixed(places);
}

/** Mean speed in km/h. */
export function kmh(metres: number, seconds: number): string {
  return seconds > 0 ? ((metres / seconds) * 3.6).toFixed(1) : "—";
}

/**
 * 9 Aug 2026. Takes a local calendar day, or a timestamp starting with one:
 * the date part is what the rider's own clock said and is never shifted.
 */
export function day(localDate: string): string {
  return new Date(`${localDate.slice(0, 10)}T00:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}
