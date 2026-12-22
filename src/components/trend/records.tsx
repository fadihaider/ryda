import Link from "next/link";
import { Card, Empty } from "@/components/ui";
import { PEAK_HR_WINDOWS, BEST_TIME_DISTANCES, type RideDetails } from "@/lib/analysis/details";
import { clock, day, distanceName, durationName, kmh } from "@/lib/format";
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

function Table({ children, head }: { children: React.ReactNode; head: string[] }) {
  return (
    <div className="table-wrap">
      <table className="data">
        <thead>
          <tr>
            {head.map((h, i) => (
              <th key={h} scope="col" className={i === 0 ? "" : "num"}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>{children}</tbody>
      </table>
    </div>
  );
}

function RideLink({ ride, children }: { ride: RideSummary; children: React.ReactNode }) {
  return (
    <Link href={{ pathname: "/ride", query: { id: ride.id } }} style={{ color: "inherit" }} title={`${ride.name}, ${day(ride.localDate)}`}>
      {children}
    </Link>
  );
}

const speedCell = (metres: number, seconds: number) => `${clock(seconds)} · ${kmh(metres, seconds)} km/h`;

const empty = <span className="faint">–</span>;

export function PeakHeartRate({ rides, since }: { rides: RideSummary[]; since: string }) {
  const recent = rides.filter((r) => r.localDate >= since);
  const rows = PEAK_HR_WINDOWS.map((window) => {
    const pick = (d: RideDetails) => d.peakHr[window];
    return { window, all: best(rides, pick, false), recent: best(recent, pick, false) };
  }).filter((r) => r.all);

  return (
    <Card
      title="Peak heart rate by period"
      hint="bpm"
      note="Each figure links to the ride that set it. Highest average heart rate held for each duration, in beats per minute, stops included. Measured, not modelled."
    >
      {rows.length === 0 ? (
        <Empty>No rides with heart rate yet.</Empty>
      ) : (
        <Table head={["Duration", "Last 90 days", "All time"]}>
          {rows.map((r) => (
            <tr key={r.window}>
              <td className="muted">{durationName(r.window)}</td>
              <td className="num">
                {r.recent ? <RideLink ride={r.recent.ride}>{Math.round(r.recent.value)}</RideLink> : empty}
              </td>
              <td className="num">
                <RideLink ride={r.all!.ride}>{Math.round(r.all!.value)}</RideLink>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}

export function FastestDistances({ rides, since }: { rides: RideSummary[]; since: string }) {
  const recent = rides.filter((r) => r.localDate >= since);
  const rows = BEST_TIME_DISTANCES.map((metres) => {
    const pick = (d: RideDetails) => d.bestTimes[metres];
    return { metres, all: best(rides, pick, true), recent: best(recent, pick, true) };
  }).filter((r) => r.all);

  return (
    <Card
      title="Fastest distances"
      hint="elapsed time"
      note="Each figure links to the ride that set it. Elapsed time over the distance, stops included, so a ride with a long café stop will not set one. The speed is the average over the whole distance."
    >
      {rows.length === 0 ? (
        <Empty>No ride is long enough for these distances yet.</Empty>
      ) : (
        <Table head={["Distance", "Last 90 days", "All time"]}>
          {rows.map((r) => (
            <tr key={r.metres}>
              <td className="muted">{distanceName(r.metres)}</td>
              <td className="num">
                {r.recent ? <RideLink ride={r.recent.ride}>{speedCell(r.metres, r.recent.value)}</RideLink> : empty}
              </td>
              <td className="num">
                <RideLink ride={r.all!.ride}>{speedCell(r.metres, r.all!.value)}</RideLink>
              </td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
