"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import type { SegmentsResponse, SegmentSummary } from "@/app/api/segments/route";
import { Card, Empty, Page, PageHeader, Segmented, SortHeader } from "@/components/ui";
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
        <Empty>
          {result.data.connected ? (
            <>
              No segment efforts have been read yet. They are read in the daily sync, or when you
              press the sync button on the{" "}
              <Link href="/account" className="link">
                Settings page
              </Link>
              .
            </>
          ) : (
            <>
              Segment efforts come from Strava. Connect it on the{" "}
              <Link href="/account" className="link">
                Settings page
              </Link>{" "}
              and this fills in.
            </>
          )}
        </Empty>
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

  const header = (key: SortKey) => (
    <SortHeader
      label={COLUMNS.find((c) => c.key === key)!.label}
      order={sort.key === key ? sort.dir : null}
      onSort={() => sortBy(key)}
    />
  );

  return (
    <Page>
      <PageHeader
        title="Segments"
        sub={`${result.data.segments.length.toLocaleString("en-GB")} Strava segments you have ridden`}
      />

      <div className="row">
        <input
          type="search"
          aria-label="Search by name or city"
          placeholder="Search name or city"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE);
          }}
          style={{ width: 220 }}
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

      {matches.length === 0 ? (
        <Empty>No segments match.</Empty>
      ) : (
        <Card flush>
          <div className="table-wrap">
            <table className="data">
              <thead>
                <tr>
                  <th>Segment</th>
                  {header("distance")}
                  {header("grade")}
                  <th>Cat</th>
                  {header("efforts")}
                  {header("best")}
                  {header("last")}
                </tr>
              </thead>
              <tbody>
                {matches.slice(0, shown).map((s) => (
                  <tr key={s.id}>
                    <td className="name">
                      <Link href={`/segments/${s.id}`}>{s.name}</Link>
                      {s.city ? <span className="faint small"> · {s.city}</span> : null}
                    </td>
                    <td className="num">{km(s.distanceMeters, 2)} km</td>
                    <td className="num">{s.meanGrade.toFixed(1)}%</td>
                    <td>
                      <ClimbBadge category={s.climbCategory} />
                    </td>
                    <td className="num">{s.efforts}</td>
                    <td className="num">{clock(s.bestSeconds)}</td>
                    <td className="num muted">{day(s.lastAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {matches.length > shown ? (
            <div style={{ padding: 10, borderTop: "1px solid var(--border)" }}>
              <button className="btn" onClick={() => setShown((n) => n + PAGE)}>
                Show more ({(matches.length - shown).toLocaleString("en-GB")} left)
              </button>
            </div>
          ) : null}
        </Card>
      )}
    </Page>
  );
}
