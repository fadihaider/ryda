"use client";

import { useCallback, useRef, useState } from "react";
import type { ParsedRide } from "@/lib/ingest/fit";

/**
 * Parsing happens in the browser.
 *
 * The file never leaves the machine until the user chooses to save it, which is
 * the right default for data that encodes where someone lives. It also means
 * the whole import path works before any storage exists.
 */
export function FileDrop({
  onRide,
  secondary = false,
}: {
  onRide: (ride: ParsedRide) => void;
  /** Something else on the screen is the main thing to press. */
  secondary?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    async (file: File) => {
      setBusy(true);
      setError(null);
      try {
        // Format handling lives in one place. Duplicating it here is how .tcx
        // and .gz support existed in the parser while the UI silently dropped
        // every such file before it got there.
        const { parseFile } = await import("@/lib/store/import");
        const parsed = await parseFile(file);
        const { isCycling } = await import("@/lib/ingest/sport");
        if (!isCycling(parsed.sport)) {
          throw new Error(
            `${file.name} is a ${parsed.sport} activity. This analyses rides — the power model is bicycle physics.`,
          );
        }
        onRide(parsed);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That file could not be read.");
      } finally {
        setBusy(false);
      }
    },
    [onRide],
  );

  const onDrop = useCallback(
    (event: React.DragEvent) => {
      event.preventDefault();
      setDragging(false);
      const file = event.dataTransfer.files?.[0];
      if (file) void handleFile(file);
    },
    [handleFile],
  );

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className="drop"
      data-over={dragging || undefined}
    >
      <button
        className={`btn ${secondary ? "" : "primary"}`}
        onClick={() => inputRef.current?.click()}
        disabled={busy}
      >
        {busy ? "Reading…" : "Choose a file"}
      </button>
      <span>
        or drop a <code>.fit</code>, <code>.gpx</code> or <code>.tcx</code> here, gzipped or not. It
        is read in your browser and nothing is uploaded.
      </span>
      <input
        ref={inputRef}
        type="file"
        accept=".fit,.gpx,.tcx,.gz"
        aria-label="Ride file"
        className="sr-only"
        // The button above opens it.
        tabIndex={-1}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void handleFile(file);
          e.target.value = "";
        }}
      />
      {error ? (
        <div className="notice error" role="alert" style={{ margin: 0, flexBasis: "100%" }}>
          {error}
        </div>
      ) : null}
    </div>
  );
}
