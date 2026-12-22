"use client";

import { useMemo, useState } from "react";
import { Chart } from "@/components/charts/chart";
import { LegendItem } from "@/components/ui";
import type { TimeGap } from "./gap";

/** The gap between two attempts over distance. Zero is where they are level. */
export function GapChart({ gap }: { gap: TimeGap }) {
  const [hovered, setHovered] = useState<number | null>(null);
  const km = useMemo(() => gap.metres.map((m) => m / 1000), [gap]);
  const data = useMemo(() => [km, gap.seconds, km.map(() => 0)], [km, gap]);

  const i = hovered ?? km.length - 1;
  const seconds = Math.round(gap.seconds[i]);
  return (
    <div>
      <div className="stream-label" style={{ marginBottom: 4 }}>
        Time gap
        <span className="legend">
          <span>At {km[i].toFixed(1)} km</span>
          <LegendItem color="--ch-wbal" label="A is">
            {seconds === 0 ? "level with B" : `${Math.abs(seconds)} s ${seconds > 0 ? "behind" : "ahead of"} B`}
          </LegendItem>
        </span>
      </div>
      <Chart
        data={data}
        height={170}
        label="Time gap between the two attempts over distance, in seconds"
        series={[
          { color: "--ch-wbal", kind: "area", width: 2 },
          { color: "--text-tertiary", dashed: true, width: 1 },
        ]}
        xFormat={(v) => `${+v.toFixed(1)} km`}
        yFormat={(v) => `${v > 0 ? "+" : ""}${Math.round(v)} s`}
        // always includes zero, where the attempts are level
        yRange={(min, max) => {
          const by = Math.max(5, (Math.max(max, 0) - Math.min(min, 0)) * 0.1);
          return [Math.min(min, 0) - by, Math.max(max, 0) + by];
        }}
        onCursor={setHovered}
        tooltip={(n) => ({
          head: `${km[n].toFixed(1)} km`,
          rows: [{ label: "A minus B", value: `${gap.seconds[n] > 0 ? "+" : ""}${Math.round(gap.seconds[n])} s`, color: "--ch-wbal" }],
        })}
      />
    </div>
  );
}
