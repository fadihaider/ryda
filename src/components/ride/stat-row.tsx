import { energyFor, type RideMetrics } from "@/lib/analysis/metrics";
import { clock } from "@/lib/format";
import { Stat, Stats } from "@/components/ui";

/**
 * The headline numbers. Every one of these recomputes when a range is selected,
 * so the row always describes exactly what is on screen.
 */
export function StatRow({
  metrics,
  ftp,
  riderKg,
  reportedCalories,
  hasMeasuredPower,
}: {
  metrics: RideMetrics;
  ftp: number;
  riderKg?: number;
  reportedCalories?: number | null;
  hasMeasuredPower: boolean;
}) {
  // The device's own figure when the file carried one, otherwise derived from
  // work. The hint says which, because they answer different questions and
  // differ by roughly a factor of two on the same ride.
  const energy = energyFor(reportedCalories, metrics.meanPower, metrics.movingSeconds);
  // Where the load came from comes first: this row truncates from the end.
  const loadHint =
    metrics.loadSource === "heart-rate"
      ? `from heart rate · ${Math.round(metrics.powerLoad)} by power`
      : hasMeasuredPower
        ? "from power"
        : "from estimated power";
  const stats: { label: string; value: string; unit?: string; hint?: string }[] = [
    {
      label: "Distance",
      value: (metrics.distanceMeters / 1000).toFixed(1),
      unit: "km",
    },
    {
      label: "Climbing",
      value: Math.round(metrics.elevationGainMeters).toLocaleString("en-GB"),
      unit: "m",
    },
    { label: "Moving", value: clock(metrics.movingSeconds) },
    {
      label: "Weighted power",
      value: Math.round(metrics.weightedPower).toString(),
      unit: "W",
      hint: "30-second weighted, estimated",
    },
    {
      label: "Intensity",
      value: metrics.intensity.toFixed(2),
      hint: `vs ${ftp} W threshold`,
    },
    {
      label: "Load",
      value: Math.round(metrics.load).toString(),
      hint: loadHint,
    },
    {
      label: "Energy",
      value: Math.round(energy.calories).toLocaleString("en-GB"),
      unit: "kcal",
      // Kept short: this row truncates hints, and which source it came from is
      // the part that must survive.
      hint: energy.source === "device" ? "from your head unit" : "derived from work",
    },
    riderKg
      ? {
          // W/kg is how cyclists actually compare efforts, and it is the number
          // that makes the mass setting legible.
          label: "Weighted W/kg",
          value: (metrics.weightedPower / riderKg).toFixed(2),
          hint: `at ${riderKg} kg`,
        }
      : {
          label: "Work",
          value: Math.round(metrics.kilojoules).toLocaleString("en-GB"),
          unit: "kJ",
        },
    metrics.decoupling
      ? {
          label: "Decoupling",
          value: `${metrics.decoupling.percent >= 0 ? "" : "−"}${Math.abs(metrics.decoupling.percent).toFixed(1)}`,
          unit: "%",
          hint: metrics.decoupling.percent < 5 ? "well coupled" : "aerobic drift",
        }
      : {
          label: "Efficiency",
          value: metrics.efficiency ? metrics.efficiency.toFixed(2) : "—",
          unit: "W/bpm",
        },
  ];

  return (
    <Stats className="grid-cols-2 sm:grid-cols-3 lg:grid-cols-9">
      {stats.map((s) => (
        <Stat key={s.label} {...s} />
      ))}
    </Stats>
  );
}
