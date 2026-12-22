import { Card } from "@/components/ui";
import type { Climb } from "@/lib/analysis/climbs";
import type { Selection } from "@/lib/cursor-store";
import { clock, km, kmh } from "@/lib/format";

/** The ride's climbs, one row each. Choosing a row selects that stretch of the ride. */
export function ClimbPanel({
  climbs,
  selection,
  onSelect,
  hasMeasuredPower,
  riderKg,
}: {
  climbs: Climb[];
  selection: Selection | null;
  onSelect: (selection: Selection | null) => void;
  hasMeasuredPower: boolean;
  /** Absent until the rider has entered it. */
  riderKg?: number;
}) {
  if (climbs.length === 0) return null;

  return (
    <Card
      title="Climbs"
      hint="auto-detected · click to inspect"
      note="Max grade is the steepest 200 m. VAM is vertical metres climbed per hour of moving time."
    >
      <div className="table-wrap">
        <table className="data">
          <thead>
            <tr>
              <th>#</th>
              <th className="num">At</th>
              <th className="num">Length</th>
              <th className="num">Gain</th>
              <th className="num">Avg / max grade</th>
              <th className="num">Time</th>
              <th className="num">Speed</th>
              <th className="num">VAM</th>
              <th className="num">Avg HR</th>
              <th className="num">{hasMeasuredPower ? "Power" : "Est. W"}{riderKg ? " · W/kg" : ""}</th>
            </tr>
          </thead>
          <tbody>
            {climbs.map((c, i) => {
              const selected = selection?.from === c.from && selection.to === c.to;
              const choose = () => onSelect(selected ? null : { from: c.from, to: c.to });
              return (
                <tr key={c.from} className={`click ${selected ? "sel" : ""}`} onClick={choose}>
                  <td>
                    <button
                      aria-pressed={selected}
                      aria-label={`Climb ${i + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        choose();
                      }}
                    >
                      {i + 1}
                    </button>
                  </td>
                  <td className="num faint">{km(c.startMeters)} km</td>
                  <td className="num">{km(c.lengthMeters, 2)} km</td>
                  <td className="num">{Math.round(c.gainMeters)} m</td>
                  <td className="num">
                    {c.meanGrade.toFixed(1)}% <span className="faint">/ {c.maxGrade.toFixed(0)}%</span>
                  </td>
                  <td className="num">{clock(c.movingSeconds)}</td>
                  <td className="num">{kmh(c.lengthMeters, c.movingSeconds)}</td>
                  <td className="num">{Math.round(c.vam)}</td>
                  <td className="num">
                    {c.meanHeartRate === null ? "–" : Math.round(c.meanHeartRate)}
                  </td>
                  <td className="num">
                    {Math.round(c.meanPower)}
                    {riderKg ? ` · ${(c.meanPower / riderKg).toFixed(2)}` : ""}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}
