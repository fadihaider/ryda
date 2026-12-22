"use client";

import { notFound } from "next/navigation";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, LegendItem, Page, PageHeader, Segmented, Tile, Tiles } from "@/components/ui";

const SURFACES = ["--page", "--surface-1", "--surface-2", "--surface-3"];
const TEXT = ["--text-primary", "--text-secondary", "--text-tertiary"];
const LINES = ["--border", "--border-strong", "--grid", "--axis"];
const ACCENT = ["--accent", "--accent-ink", "--accent-soft"];
const STATUS = ["--good", "--warning", "--critical"];
const SERIES = ["blue", "orange", "aqua", "yellow", "magenta", "green", "violet", "red", "gray"].map(
  (n) => `--s-${n}`,
);
const CHANNELS = [
  "--ch-elevation",
  "--ch-speed",
  "--ch-hr",
  "--ch-power",
  "--ch-cadence",
  "--ch-wbal",
  "--ch-fitness",
  "--ch-fatigue",
  "--ch-form",
  "--ch-load",
];
const ZONES = [1, 2, 3, 4, 5, 6, 7].map((n) => `--zone-${n}`);

function Swatches({ title, hint, tokens }: { title: string; hint?: string; tokens: string[] }) {
  return (
    <Card title={title} hint={hint}>
      <div className="grid g3">
        {tokens.map((token) => (
          <div key={token} className="row">
            <span
              className="dot"
              style={{
                width: 22,
                height: 22,
                borderRadius: 5,
                border: "1px solid var(--border-strong)",
                background: `var(${token})`,
              }}
            />
            <span className="small num">{token}</span>
          </div>
        ))}
      </div>
    </Card>
  );
}

/**
 * The token reference exists to build this app, not to be part of it. Kept
 * routable in development, gone in production.
 */
export default function DesignPage() {
  if (process.env.NODE_ENV === "production") notFound();

  return (
    <Page>
      <PageHeader title="Design" sub="Tokens and shared pieces, in the current theme">
        <ThemeToggle />
      </PageHeader>

      <div className="grid g2">
        <Swatches title="Surfaces" tokens={SURFACES} />
        <Swatches title="Text" tokens={TEXT} />
        <Swatches title="Lines" tokens={LINES} />
        <Swatches title="Accent and status" tokens={[...ACCENT, ...STATUS]} />
      </div>
      <Swatches title="Series" hint="chart and map colours" tokens={SERIES} />
      <Swatches title="Channels" hint="what each measurement is drawn in" tokens={CHANNELS} />
      <Swatches title="Zones" hint="one ramp, 1 to 7" tokens={ZONES} />

      <Card title="Pieces" hint="from components/ui.tsx">
        <div className="stack">
          <Tiles>
            <Tile label="Distance" value="42.3" unit="km" sub="4 rides" />
            <Tile label="Time" value="1:42:10" />
            <Tile label="Power" value="212" unit="W" sub="2.9 W/kg" />
          </Tiles>
          <div className="legend">
            <LegendItem color="--ch-fitness" label="Fitness">59</LegendItem>
            <LegendItem color="--ch-fatigue" label="Fatigue">25</LegendItem>
            <LegendItem color="--ch-form" label="Form">+32</LegendItem>
          </div>
          <div className="row">
            <Segmented
              label="Example"
              options={[
                { value: "a", label: "3m" },
                { value: "b", label: "1y" },
              ]}
              value="b"
              onChange={() => {}}
            />
            <button className="btn" type="button">Button</button>
            <button className="btn primary" type="button">Primary</button>
            <span className="pill">Pill</span>
            <span className="pill accent">Accent</span>
            <span className="pill warn">Warning</span>
          </div>
          <div className="notice">A notice, for something the rider should read.</div>
        </div>
      </Card>
    </Page>
  );
}
