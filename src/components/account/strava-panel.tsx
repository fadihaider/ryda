"use client";

import { useEffect, useRef, useState } from "react";
import { Card } from "@/components/ui";
import { syncQuietly } from "@/lib/sync/client";
import type { StravaProgress } from "@/lib/strava/sync";

interface Status {
  configured: boolean;
  connected: boolean;
  progress: StravaProgress | null;
}

/** What the callback's ?strava= outcome means, in words. */
const OUTCOMES: Record<string, string> = {
  connected: "Connected. The history is being listed now.",
  denied: "Strava access was declined.",
  "scope-missing": "Strava was connected without activity access, so there is nothing to sync. Connect again and leave “View data about your activities” ticked.",
  "state-mismatch": "That Strava response did not match a connection started here. Try again.",
  "exchange-failed": "Strava did not accept the authorisation code. Try again.",
  "signed-out": "Sign in first, then connect Strava.",
  "no-code": "Strava returned without an authorisation code. Try again.",
};

/**
 * Strava connection, backfill progress, and the buttons that move it along.
 *
 * The server does the syncing on its own — a webhook for new rides and a daily
 * job for everything else. This panel only shows where that has got to, and
 * lets the backfill run faster while the page is open.
 */
export function StravaPanel() {
  const [status, setStatus] = useState<Status | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);
  const stop = useRef(false);

  async function refresh() {
    try {
      const res = await fetch("/api/strava/status");
      if (!res.ok) throw new Error(`server said ${res.status}`);
      setStatus((await res.json()) as Status);
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not reach the server");
    }
  }

  useEffect(() => {
    const outcome = new URLSearchParams(window.location.search).get("strava");
    if (outcome) {
      setNotice(OUTCOMES[outcome] ?? outcome);
      window.history.replaceState(null, "", window.location.pathname);
    }
    void refresh();
  }, []);

  /** Run batches back to back until the queue is empty, the limit is hit, or Stop. */
  async function run() {
    setRunning(true);
    setError(null);
    stop.current = false;
    try {
      let before = "";
      while (!stop.current) {
        const res = await fetch("/api/strava/sync", { method: "POST" });
        if (!res.ok) throw new Error(`server said ${res.status}`);
        const { progress } = (await res.json()) as { progress: StravaProgress };
        setStatus((s) => (s ? { ...s, progress } : s));
        if (progress.error) throw new Error(progress.error);
        const finished = progress.listComplete && progress.done >= progress.rides;
        // A batch that moved nothing is waiting on rides set aside for retry,
        // which only the nightly job releases. Looping would spin forever.
        const now = `${progress.rides}/${progress.done}/${progress.skipped}`;
        if (finished || progress.pausedUntil || now === before) break;
        before = now;
      }
      // Bring what arrived into this browser, the same way an import would.
      await syncQuietly();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Strava sync failed");
    } finally {
      setRunning(false);
    }
  }

  async function disconnect() {
    setError(null);
    const res = await fetch("/api/strava/disconnect", { method: "POST" });
    if (!res.ok) setError(`server said ${res.status}`);
    await refresh();
  }

  const progress = status?.progress ?? null;
  const backlog = progress ? !progress.listComplete || progress.done < progress.rides : false;

  return (
    <Card title="Strava">
      {status === null ? (
        <p className="muted" style={{ margin: 0 }}>Checking…</p>
      ) : !status.configured ? (
        <p className="prose" style={{ margin: 0 }}>
          Not set up on this server. STRAVA_CLIENT_ID and STRAVA_CLIENT_SECRET need to be in the
          environment.
        </p>
      ) : !progress ? (
        <>
          <p className="prose" style={{ marginTop: 0 }}>
            Connect to bring rides in from Strava automatically: new ones within seconds of
            uploading, and your history in the background. A file imported here always replaces
            Strava&apos;s copy of the same ride.
          </p>
          <a href="/api/strava/connect" className="btn primary">
            Connect Strava
          </a>
        </>
      ) : (
        <>
          <dl className="kv" style={{ margin: "0 0 12px" }}>
            <dt>Rides</dt>
            <dd>
              {progress.listComplete
                ? `${progress.done} of ${progress.rides}`
                : `${progress.rides} found so far, listing…`}
            </dd>
            <dt>From Strava</dt>
            <dd>{progress.imported}</dd>
            <dt>Matched to your files</dt>
            <dd>{progress.linked}</dd>
            <dt>Other activities skipped</dt>
            <dd>{progress.skipped}</dd>
            {progress.failed > 0 ? (
              <>
                <dt>Failed</dt>
                <dd style={{ color: "var(--warning)" }}>{progress.failed}</dd>
              </>
            ) : null}
          </dl>
          {progress.pausedUntil ? (
            <p className="muted small" style={{ margin: "0 0 12px" }}>
              Strava&apos;s read limit reached; continues after{" "}
              {new Date(progress.pausedUntil).toLocaleTimeString([], {
                hour: "2-digit",
                minute: "2-digit",
              })}
              .
            </p>
          ) : null}

          <div className="row">
            {running ? (
              <button
                className="btn"
                onClick={() => {
                  stop.current = true;
                }}
              >
                Stop
              </button>
            ) : (
              <button className="btn primary" onClick={run}>
                {backlog ? "Continue backfill now" : "Sync from Strava now"}
              </button>
            )}
            <button className="btn" onClick={disconnect} disabled={running}>
              Disconnect
            </button>
          </div>

          <p className="muted small" style={{ margin: "10px 0 0" }}>
            {running
              ? "Working… keep this page open to keep going. Closing it is fine; the nightly job carries on."
              : "New rides arrive on their own. The history also fills in nightly, about 90 rides a night, without this page open."}
          </p>
        </>
      )}

      {notice ? <div className="notice" style={{ margin: "12px 0 0" }}>{notice}</div> : null}
      {error ? <div className="notice error" style={{ margin: "12px 0 0" }}>{error}</div> : null}
    </Card>
  );
}
