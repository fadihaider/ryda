"use client";

import { useEffect, useState } from "react";
import { Card } from "@/components/ui";
import { libraryChanged } from "@/lib/store/library";
import { listRides } from "@/lib/store/rides";
import {
  fetchRemoteRides,
  OtherAccountError,
  sync,
  type SyncProgress,
  type SyncResult,
} from "@/lib/sync/client";

export function SyncPanel() {
  const [local, setLocal] = useState<number | null>(null);
  const [remote, setRemote] = useState<number | null>(null);
  const [progress, setProgress] = useState<SyncProgress | null>(null);
  const [result, setResult] = useState<SyncResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recomputing, setRecomputing] = useState(false);
  const [recomputed, setRecomputed] = useState<number | null>(null);

  async function refresh() {
    try {
      const [l, r] = await Promise.all([listRides(), fetchRemoteRides()]);
      setLocal(l.length);
      setRemote(r.rides.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : "could not reach the server");
    }
  }

  useEffect(() => {
    void refresh();
  }, []);

  async function run() {
    setError(null);
    setResult(null);
    try {
      const outcome = await sync({ onProgress: setProgress }).catch((e) => {
        const adopt =
          e instanceof OtherAccountError &&
          confirm(
            "The rides in this browser were synced with another account. Copy them into this one?",
          );
        if (!adopt) throw e;
        return sync({ onProgress: setProgress, adopt });
      });
      setResult(outcome);
      libraryChanged();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "sync failed");
    } finally {
      setProgress(null);
    }
  }

  async function recompute() {
    setRecomputing(true);
    setError(null);
    try {
      const res = await fetch("/api/rides/recompute", { method: "POST" });
      if (!res.ok) throw new Error(`server said ${res.status}`);
      const body = (await res.json()) as { recomputed: number };
      setRecomputed(body.recomputed);
    } catch (e) {
      setError(e instanceof Error ? e.message : "recompute failed");
    } finally {
      setRecomputing(false);
    }
  }

  return (
    <Card title="Sync">
      <dl className="kv" style={{ margin: "0 0 12px" }}>
        <dt>In this browser</dt>
        <dd>{local ?? "…"}</dd>
        <dt>On the server</dt>
        <dd>{remote ?? "…"}</dd>
      </dl>

      <p className="muted small" style={{ margin: "0 0 12px" }}>
        Sync copies rides in both directions and matches them by start time and duration, so
        importing the same file on two devices converges on one ride rather than two. Rides pulled
        down are re-analysed here with your current weight and threshold, not trusted from the
        server.
      </p>

      <div className="row">
        <button className="btn" onClick={run} disabled={progress !== null}>
          {progress ? "Syncing…" : "Sync now"}
        </button>
        <button className="btn" onClick={recompute} disabled={recomputing}>
          {recomputing ? "Recomputing…" : "Recompute on the server"}
        </button>
      </div>

      <p className="muted small" style={{ margin: "10px 0 0" }}>
        Stored figures are an interpretation of the samples, so they go stale when the model
        improves. Saving your rider settings already re-derives them; this is the button for when
        nothing about you changed but the maths did.
        {recomputed !== null ? <b> Re-derived {recomputed} rides.</b> : null}
      </p>

      {progress ? (
        <p className="muted small" style={{ margin: "10px 0 0" }}>
          {progress.phase === "push" ? "Uploading" : "Downloading"} {progress.done}/{progress.total}
          {" · "}
          {progress.name}
        </p>
      ) : null}

      {result ? (
        <div className="notice" style={{ margin: "12px 0 0" }}>
          Uploaded {result.pushed}, downloaded {result.pulled}
          {result.removed > 0 ? `, removed ${result.removed} Strava copies` : ""}.
          {result.failed.length > 0 ? ` ${result.failed.length} failed: ${result.failed[0].reason}.` : ""}
        </div>
      ) : null}

      {error ? <div className="notice error" style={{ margin: "12px 0 0" }}>{error}</div> : null}
    </Card>
  );
}
