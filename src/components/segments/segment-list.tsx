"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SegmentsResponse, SegmentSummary } from "@/app/api/segments/route";
import { Page, PageHeader, Panel, Segmented } from "@/components/ui";
import { clock, day, km } from "@/lib/format";
import { ClimbBadge, Fallback, useRemote } from "./remote";

const PAGE = 100;

type SortKey = "efforts" | "best" | "last" | "distance" | "grade";

const COLUMNS: {
  key: SortKey;
  label: string;
  value: (s: SegmentSummary) => number;
  /** Direction of the first click. */
  first: "asc" | "desc";
}[] = [
  { key: "efforts", label: "Efforts", value: (s) => s.efforts, first: "desc" },
  { key: "best", label: "Best", value: (s) => s.bestSeconds, first: "asc" },
  { key: "last", label: "Last ridden", value: (s) => Date.parse(s.lastAt), first: "desc" },
  { key: "distance", label: "Distance", value: (s) => s.distanceMeters, first: "desc" },
  { key: "grade", label: "Grade", value: (s) => s.meanGrade, first: "desc" },
];

const MINIMUMS = [
  { value: "1", label: "All" },
  { value: "2", label: "2+" },
  { value: "5", label: "5+" },
  { value: "10", label: "10+" },
] as const;

export function SegmentList() {
  const [result, retry] = useRemote<SegmentsResponse>("/api/segments");
  const [query, setQuery] = useState("");
  const [minimum, setMinimum] = useState<(typeof MINIMUMS)[number]["value"]>("2");
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "efforts",
    dir: "desc",
  });
  const [shown, setShown] = useState(PAGE);

  const data = result.state === "ok" ? result.data : null;
  const matches = useMemo(() => {
    if (!data) return [];
    const needle = query.trim().toLowerCase();
    const value = COLUMNS.find((c) => c.key === sort.key)!.value;
    const sign = sort.dir === "asc" ? 1 : -1;
    return data.segments
      .filter(
        (s) =>
          s.efforts >= Number(minimum) &&
          (s.name.toLowerCase().includes(needle) || s.city?.toLowerCase().includes(needle)),
      )
      .sort((a, b) => sign * (value(a) - value(b)));
  }, [data, query, minimum, sort]);

  if (result.state !== "ok") {
    return (
      <Page>
        <PageHeader title="Segments" />
        <Fallback state={result.state} retry={retry} />
      </Page>
    );
  }

  if (result.data.segments.length === 0) {
    return (
      <Page>
        <PageHeader title="Segments" />
        <p className="max-w-prose text-[13px] leading-relaxed text-ink-secondary">
          {result.data.connected ? (
            <>
              No segment efforts have been read yet. They are read in the daily sync, or when you
              press the sync button on the{" "}
              <Link href="/account" className="text-ink underline underline-offset-2">
                account page
              </Link>
              .
            </>
          ) : (
            <>
              Segment efforts come from Strava. Connect it on the{" "}
              <Link href="/account" className="text-ink underline underline-offset-2">
                account page
              </Link>{" "}
              and this fills in.
            </>
          )}
        </p>
      </Page>
    );
  }

  function sortBy(key: SortKey) {
    const first = COLUMNS.find((c) => c.key === key)!.first;
    setSort((s) => ({
      key,
      dir: s.key === key ? (s.dir === "asc" ? "desc" : "asc") : first,
    }));
    setShown(PAGE);
  }

  return (
    <Page>
      <PageHeader title="Segments">
        {result.data.segments.length.toLocaleString("en-GB")} Strava segments you have ridden
      </PageHeader>

      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input
          type="search"
          aria-label="Search by name or city"
          placeholder="Search name or city"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          className="w-full rounded-lg border border-hairline bg-surface-2 px-3 py-1.5 text-[13px] text-ink placeholder:text-ink-muted sm:w-64"
        />
        <Segmented
          label="Minimum efforts"
          options={MINIMUMS}
          value={minimum}
          onChange={(m) => {
            setMinimum(m);
            setShown(PAGE);
          }}
        />
      </div>

      <Panel
        title={`${matches.length.toLocaleString("en-GB")} ${matches.length === 1 ? "segment" : "segments"}`}
      >
        {matches.length === 0 ? (
          <p className="px-4 py-6 text-[13px] text-ink-muted">No segments match.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-[13px]">
              <thead>
                <tr className="bg-surface-2 text-left text-[11px] uppercase tracking-wide text-ink-muted">
                  <th className="px-4 py-2 font-medium">Segment</th>
                  {COLUMNS.map((c) => (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={
                        sort.key !== c.key
                          ? undefined
                          : sort.dir === "asc"
                            ? "ascending"
                            : "descending"
                      }
                      className="px-3 py-2 text-right font-medium"
                    >
                      <button
                        onClick={() => sortBy(c.key)}
                        className="uppercase tracking-wide hover:text-ink-secondary"
                      >
                        {c.label}
                        <span aria-hidden className="inline-block w-3 text-left">
                          {sort.key === c.key ? (sort.dir === "asc" ? "↑" : "↓") : ""}
                        </span>
                      </button>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {matches.slice(0, shown).map((s) => (
                  <tr key={s.id} className="border-t border-hairline">
                    <td className="px-4 py-2.5">
                      <Link href={`/segments/${s.id}`} className="text-ink hover:underline">
                        {s.name}
                      </Link>{" "}
                      <ClimbBadge category={s.climbCategory} />
                      {s.city ? <div className="text-[11px] text-ink-muted">{s.city}</div> : null}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink">{s.efforts}</td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink">
                      {clock(s.bestSeconds)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                      {day(s.lastAt)}
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                      {km(s.distanceMeters, 2)} km
                    </td>
                    <td className="px-3 py-2.5 text-right tabular-nums text-ink-secondary">
                      {s.meanGrade.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {matches.length > shown ? (
          <div className="border-t border-hairline px-4 py-3">
            <button
              onClick={() => setShown((n) => n + PAGE)}
              className="rounded-md border border-hairline bg-surface-2 px-3 py-1.5 text-[13px] font-medium text-ink transition-colors hover:bg-surface-3"
            >
              Show more ({(matches.length - shown).toLocaleString("en-GB")} left)
            </button>
          </div>
        ) : null}
      </Panel>
    </Page>
  );
}
