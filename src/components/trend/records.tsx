import Link from "next/link";
import { Panel } from "@/components/ui";
import { PEAK_HR_WINDOWS, BEST_TIME_DISTANCES, type RideDetails } from "@/lib/analysis/details";
import { clock, day, kmh } from "@/lib/format";
import type { RideSummary } from "@/lib/store/rides";

interface Best {
  value: number;
  ride: RideSummary;
}

/** The ride with the highest (or lowest) figure `pick` finds, if any has one. */
function best(
  rides: RideSummary[],
  pick: (details: RideDetails) => number | undefined,
  lowest: boolean,
): Best | null {
  let found: Best | null = null;
  for (const ride of rides) {
    const value = ride.details ? pick(ride.details) : undefined;
    if (value === undefined) continue;
    if (!found || (lowest ? value < found.value : value > found.value)) found = { value, ride };
  }
  return found;
}

const th = "px-4 py-2 text-left text-[11px] font-medium uppercase tracking-wide text-ink-muted";
const td = "px-4 py-2 tabular-nums";

function Table({ children, head }: { children: React.ReactNode; head: string[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full whitespace-nowrap text-[13px] text-ink">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} scope="col" className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">{children}</tbody>
      </table>
    </div>
  );
}

function RideLink({ ride }: { ride: RideSummary }) {
  return (
    <>
      <Link
        href={{ pathname: "/ride", query: { id: ride.id } }}
        className="inline-block max-w-[14rem] truncate align-bottom text-ink-secondary underline-offset-2 hover:underline"
      >
        {ride.name}
      </Link>{" "}
      <span className="text-ink-muted">{day(ride.localDate)}</span>
    </>
  );
}

const empty = <span className="text-ink-muted">–</span>;

const seconds = (s: number) => (s < 60 ? `${s} s` : `${s / 60} min`);

export function PeakHeartRate({ rides, since }: { rides: RideSummary[]; since: string }) {
  const recent = rides.filter((r) => r.localDate >= since);
  const rows = PEAK_HR_WINDOWS.map((window) => {
    const pick = (d: RideDetails) => d.peakHr[window];
    return { window, all: best(rides, pick, false), recent: best(recent, pick, false) };
  }).filter((r) => r.all);

  return (
    <Panel
      title="Peak heart rate by duration"
      note="Highest average heart rate held for each duration, in beats per minute, stops included. Measured, not modelled."
    >
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-ink-muted">No rides with heart rate yet.</p>
      ) : (
        <Table head={["Duration", "Last 90 days", "All time", "Set on"]}>
          {rows.map((r) => (
            <tr key={r.window}>
              <th scope="row" className={`${td} text-left font-normal text-ink-secondary`}>
                {seconds(r.window)}
              </th>
              <td className={td}>{r.recent ? Math.round(r.recent.value) : empty}</td>
              <td className={`${td} font-semibold`}>{Math.round(r.all!.value)}</td>
              <td className={td}>
                <RideLink ride={r.all!.ride} />
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}

const distance = (metres: number) => (metres === 160_934 ? "100 miles" : `${metres / 1000} km`);

export function FastestDistances({ rides, since }: { rides: RideSummary[]; since: string }) {
  const recent = rides.filter((r) => r.localDate >= since);
  const rows = BEST_TIME_DISTANCES.map((metres) => {
    const pick = (d: RideDetails) => d.bestTimes[metres];
    return { metres, all: best(rides, pick, true), recent: best(recent, pick, true) };
  }).filter((r) => r.all);

  return (
    <Panel
      title="Fastest distances"
      note="Elapsed time over the distance, stops included, so a ride with a long café stop will not set one. The speed is the average over the whole distance."
    >
      {rows.length === 0 ? (
        <p className="px-4 py-6 text-[13px] text-ink-muted">
          No ride is long enough for these distances yet.
        </p>
      ) : (
        <Table head={["Distance", "All time", "Average", "Set on", "Last 90 days"]}>
          {rows.map((r) => (
            <tr key={r.metres}>
              <th scope="row" className={`${td} text-left font-normal text-ink-secondary`}>
                {distance(r.metres)}
              </th>
              <td className={`${td} font-semibold`}>{clock(r.all!.value)}</td>
              <td className={td}>{kmh(r.metres, r.all!.value)} km/h</td>
              <td className={td}>
                <RideLink ride={r.all!.ride} />
              </td>
              <td className={td}>
                {r.recent ? `${clock(r.recent.value)} (${kmh(r.metres, r.recent.value)} km/h)` : empty}
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Panel>
  );
}
