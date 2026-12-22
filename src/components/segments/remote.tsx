"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Empty } from "@/components/ui";

export type Remote<T> =
  | { state: "loading" }
  | { state: "ok"; data: T }
  | { state: "signed-out" }
  | { state: "missing" }
  | { state: "failed" };

/** A GET of the server's own data, and a way to try it again. */
export function useRemote<T>(url: string): [Remote<T>, () => void] {
  const [attempt, setAttempt] = useState(0);
  const key = `${attempt}:${url}`;
  const [done, setDone] = useState<{ key: string; result: Remote<T> } | null>(null);

  useEffect(() => {
    let live = true;
    fetch(url)
      .then(async (res): Promise<Remote<T>> => {
        if (res.status === 401) return { state: "signed-out" };
        if (res.status === 404) return { state: "missing" };
        return res.ok ? { state: "ok", data: await res.json() } : { state: "failed" };
      })
      .catch((): Remote<T> => ({ state: "failed" }))
      .then((result) => live && setDone({ key, result }));
    return () => {
      live = false;
    };
  }, [url, key]);

  const result: Remote<T> = done?.key === key ? done.result : { state: "loading" };
  return [result, () => setAttempt((n) => n + 1)];
}

/** What to show in place of the page until its data has arrived. */
export function Fallback({
  state,
  retry,
}: {
  state: Exclude<Remote<unknown>["state"], "ok">;
  retry: () => void;
}) {
  return (
    <Empty>
      {state === "loading" ? (
        "Loading…"
      ) : state === "signed-out" ? (
        <>
          Segments come from Strava and are kept on the server, so they need an account.{" "}
          <Link href="/account" className="link">
            Sign in on the Settings page
          </Link>
          .
        </>
      ) : state === "missing" ? (
        <>
          No such segment.{" "}
          <Link href="/segments" className="link">
            All segments
          </Link>
        </>
      ) : (
        <>
          Could not load this from the server.{" "}
          <button onClick={retry} className="link">
            Try again
          </button>
        </>
      )}
    </Empty>
  );
}

const CATEGORIES = ["", "Cat 4", "Cat 3", "Cat 2", "Cat 1", "HC"];

/** Strava's climb category: 1 is the easiest climb it names, 5 is hors catégorie. */
export function ClimbBadge({ category }: { category: number }) {
  if (category < 1 || category >= CATEGORIES.length) return null;
  return <span className="pill">{CATEGORIES[category]}</span>;
}
