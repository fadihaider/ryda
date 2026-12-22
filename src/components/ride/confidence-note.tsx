import type { ConfidenceLevel, PowerConfidence } from "@/lib/analysis/types";

/**
 * Honesty about the power estimate, on the page rather than in a tooltip.
 *
 * Status colour is always paired with a glyph and a label — colour never
 * carries the meaning alone.
 */
const PRESENTATION: Record<ConfidenceLevel, { color: string; glyph: string; title: string }> = {
  high: { color: "--good", glyph: "●", title: "High confidence" },
  moderate: { color: "--warning", glyph: "◐", title: "Moderate confidence" },
  low: { color: "--s-orange", glyph: "◑", title: "Low confidence" },
  unusable: { color: "--critical", glyph: "○", title: "Not trustworthy" },
};

export function ConfidenceNote({
  confidence,
  hasMeasuredPower,
}: {
  confidence: PowerConfidence;
  hasMeasuredPower: boolean;
}) {
  if (hasMeasuredPower) return <div className="muted">Measured by a power meter.</div>;
  const p = PRESENTATION[confidence.level];
  return (
    <div>
      <div className="row" style={{ fontWeight: 500 }}>
        <span aria-hidden style={{ color: `var(${p.color})` }}>
          {p.glyph}
        </span>
        {p.title}
        <span className="faint small">estimated, not measured</span>
      </div>
      <p className="small muted" style={{ marginTop: 4 }}>
        {confidence.summary} Expect roughly ±30–40&nbsp;W even in good conditions; wind and drafting
        cannot be recovered from a GPS trace.
      </p>
    </div>
  );
}
