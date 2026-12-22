"use client";

import Link from "next/link";
import { useState } from "react";
import { Page, PageHeader } from "@/components/ui";
import { useSession } from "@/lib/auth-client";
import type { ParsedRide } from "@/lib/ingest/fit";
import { importRide } from "@/lib/store/import";
import { libraryChanged } from "@/lib/store/library";
import { syncQuietly } from "@/lib/sync/client";
import { loadSettings } from "@/lib/rider-settings";
import { FileDrop } from "./file-drop";
import { RideView } from "./ride-view";

type SaveState = "idle" | "saving" | "saved" | "updated" | "error";

export function ImportSurface({
  welcome = false,
  onOpenChange,
}: {
  /** Introduce the app, for a browser with no rides yet. */
  welcome?: boolean;
  /** Told when a ride is opened from a file, and when it is closed. */
  onOpenChange?: (open: boolean) => void;
}) {
  const [ride, setRide] = useState<ParsedRide | null>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");

  function open(next: ParsedRide | null) {
    setRide(next);
    setSaveState("idle");
    onOpenChange?.(next !== null);
  }

  async function save() {
    if (!ride) return;
    setSaveState("saving");
    try {
      const result = await importRide(ride, loadSettings());
      libraryChanged();
      void syncQuietly();
      setSaveState(result.replaced ? "updated" : "saved");
    } catch {
      setSaveState("error");
    }
  }

  if (!ride) {
    return welcome ? (
      <Welcome onRide={open} />
    ) : (
      <Page>
        <PageHeader title="Import" sub="Open one ride and look before you save it" />
        <FileDrop onRide={open} />
        <div className="small faint">
          Many rides at once, or a whole Strava export? Add them on{" "}
          <Link href="/library" className="link">
            Rides
          </Link>
          .
        </div>
      </Page>
    );
  }

  const saved = saveState === "saved" || saveState === "updated";
  return (
    <div className="stack">
      <div className="card row" style={{ padding: "8px 14px" }}>
        <span className="muted">
          {ride.devices.length > 0 ? `Recorded on ${ride.devices.join(" + ")}. ` : ""}
          Read in your browser, not uploaded.
        </span>
        <span className="spacer" />
        {saved ? (
          <span role="status">
            {saveState === "updated" ? "Updated" : "Saved"}.{" "}
            <Link href="/trend" className="link">
              See your fitness
            </Link>
          </span>
        ) : (
          <button className="btn primary" onClick={save} disabled={saveState === "saving"}>
            {saveState === "saving" ? "Saving…" : "Save ride"}
          </button>
        )}
        {saveState === "error" ? (
          <span role="alert" style={{ color: "var(--critical)" }}>
            Could not save
          </span>
        ) : null}
        <button className="btn" onClick={() => open(null)}>
          Close
        </button>
      </div>
      <RideView
        streams={ride.streams}
        meta={ride.meta}
        name={ride.name}
        startedAt={ride.startedAt}
        reportedCalories={ride.reported.calories}
      />
    </div>
  );
}

function Welcome({ onRide }: { onRide: (ride: ParsedRide) => void }) {
  const { data: session, isPending } = useSession();
  return (
    <div className="hero">
      <h1>Ride analysis for riders without a power meter.</h1>
      <p>Ryda reads your rides from Strava or from files, and works from heart rate, speed and terrain.</p>
      <ul>
        <li>Training load from heart rate, with fitness, fatigue and form</li>
        <li>Estimated power, and how far to trust it on each ride</li>
        <li>Climbs, aerobic efficiency and decoupling</li>
        <li>Same-route comparison and segment history</li>
      </ul>
      {isPending || session ? null : (
        <Link href="/account" className="btn primary" style={{ padding: "9px 16px", fontSize: 14, margin: "8px 0 18px" }}>
          Sign in and connect Strava
        </Link>
      )}
      {session ? (
        <p>
          No rides here yet. Connect Strava in{" "}
          <Link href="/account" className="link">
            Settings
          </Link>
          , or open a file.
        </p>
      ) : null}
      <FileDrop onRide={onRide} secondary={!session} />
    </div>
  );
}
