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

/** The calendar day on this browser's clock, YYYY-MM-DD. */
export function today(): string {
  const d = new Date();
  const pad = (v: number) => String(v).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** "Today", "Yesterday", "4 days ago", then the date. */
export function relativeDay(localDate: string, today: string): string {
  const days = Math.round((Date.parse(today) - Date.parse(localDate.slice(0, 10))) / 86_400_000);
  if (days === 0) return "Today";
  if (days === 1) return "Yesterday";
  return days > 1 && days < 7 ? `${days} days ago` : day(localDate);
}

/** A cutoff the app compares rides over: "10 s", "20 min". */
export const durationName = (seconds: number) => (seconds < 60 ? `${seconds} s` : `${seconds / 60} min`);

/** A distance the app keeps a fastest time for: "5 km", "100 mi". */
export const distanceName = (metres: number) => (metres === 160_934 ? "100 mi" : `${metres / 1000} km`);
