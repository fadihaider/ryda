import type { Selection } from "@/lib/cursor-store";
import type { Climb } from "@/lib/analysis/climbs";
import { clock, km } from "@/lib/format";
import { Panel } from "@/components/ui";

const HEADERS = [
  "Start km",
  "Length km",
  "Gain m",
  "Mean %",
  "Steepest %",
  "Time",
  "VAM m/h",
  "HR bpm",
];

/** The ride's climbs, one row each. Choosing a row selects that stretch of the ride. */
export function ClimbPanel({
  climbs,
  selection,
  onSelect,
  hasMeasuredPower,
}: {
  climbs: Climb[];
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
  hasMeasuredPower: boolean;
}) {
  if (climbs.length === 0) return null;

  return (
    <Panel
      title="Climbs"
      aside={<span className="text-[11px] text-ink-muted">choose one to select it</span>}
      note={
        <>
          Steepest is the steepest 200 m. VAM is vertical metres climbed per hour of moving time.
          {hasMeasuredPower ? "" : " Power is estimated."}
        </>
      }
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-[13px]">
          <thead>
            <tr className="bg-surface-2 text-right text-[11px] uppercase tracking-wide text-ink-muted">
              {[...HEADERS, hasMeasuredPower ? "Power W" : "Est. power W"].map((h) => (
                <th key={h} scope="col" className="whitespace-nowrap px-3 py-2 font-medium">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="tabular-nums text-ink-secondary">
            {climbs.map((c) => {
              const selected = selection?.from === c.from && selection.to === c.to;
              return (
                <tr
                  key={c.from}
                  className={`border-t border-hairline text-right ${selected ? "bg-surface-2" : ""}`}
                >
                  <td className="p-0">
                    <button
                      onClick={() => onSelect(selected ? null : { from: c.from, to: c.to })}
                      aria-pressed={selected}
                      className={`w-full border-l-2 px-3 py-2 text-right hover:bg-surface-2 ${
                        selected
                          ? "border-[var(--brand)] font-semibold text-ink"
                          : "border-transparent text-ink"
                      }`}
                    >
                      {km(c.startMeters)}
                    </button>
                  </td>
                  <td className="px-3 py-2">{km(c.lengthMeters, 2)}</td>
                  <td className="px-3 py-2">{Math.round(c.gainMeters)}</td>
                  <td className="px-3 py-2">{c.meanGrade.toFixed(1)}</td>
                  <td className="px-3 py-2">{c.maxGrade.toFixed(1)}</td>
                  <td className="px-3 py-2">{clock(c.movingSeconds)}</td>
                  <td className="px-3 py-2">{Math.round(c.vam)}</td>
                  <td className="px-3 py-2">
                    {c.meanHeartRate === null ? "—" : Math.round(c.meanHeartRate)}
                  </td>
                  <td className="px-3 py-2">{Math.round(c.meanPower)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
