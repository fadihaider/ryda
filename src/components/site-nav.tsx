"use client";

import type { Route } from "next";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ThemeToggle } from "@/components/theme-toggle";
import { useSession } from "@/lib/auth-client";
import { onLibraryChange } from "@/lib/store/library";
import { listRides } from "@/lib/store/rides";
import { syncQuietly } from "@/lib/sync/client";

const LINKS: { href: Route; label: string; icon: string; also?: string }[] = [
  { href: "/", label: "Dashboard", icon: "M3 13h8V3H3v10zm0 8h8v-6H3v6zm10 0h8V11h-8v10zm0-18v6h8V3h-8z" },
  { href: "/library", label: "Rides", icon: "M4 6h16M4 12h16M4 18h16", also: "/ride" },
  { href: "/trend", label: "Fitness", icon: "M3 17l6-6 4 4 8-8M14 7h7v7" },
  { href: "/power", label: "Power", icon: "M13 2L4 14h7l-1 8 9-12h-7l1-8z" },
  {
    href: "/routes",
    label: "Routes",
    icon: "M6 19a2 2 0 100-4 2 2 0 000 4zM18 9a2 2 0 100-4 2 2 0 000 4zM6 15V9a4 4 0 014-4h2m6 4v6a4 4 0 01-4 4h-2",
  },
  { href: "/segments", label: "Segments", icon: "M3 20l6-8 4 4 8-11" },
  { href: "/heatmap", label: "Heatmap", icon: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zm0 0v14m6-12v14" },
  { href: "/import", label: "Import", icon: "M12 3v12m0 0l-5-5m5 5l5-5M4 21h16" },
  {
    href: "/account",
    label: "Settings",
    icon: "M12 15a3 3 0 100-6 3 3 0 000 6zm7.4-3a7.4 7.4 0 00-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 00-2-1.2L14.5 3h-4l-.4 2.6a7 7 0 00-2 1.2l-2.4-1-2 3.4 2 1.6a7.4 7.4 0 000 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 002 1.2l.4 2.6h4l.4-2.6a7 7 0 002-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2z",
  },
];

/** `/ride` belongs to Rides, but `/rides…` and `/routes` do not belong to `/ride`. */
const under = (pathname: string, href: string) =>
  pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

export function SiteNav() {
  const pathname = usePathname();

  return (
    <aside className="side">
      <Link href="/" className="logo">
        <Logo />
        ryda
      </Link>
      <nav className="nav" aria-label="Main">
        {LINKS.map((link) => {
          const active = under(pathname, link.href) || (link.also !== undefined && under(pathname, link.also));
          return (
            <Link
              key={link.href}
              href={link.href}
              aria-current={active ? "page" : undefined}
              // The words are hidden on a phone, where only the icons fit.
              aria-label={link.label}
              title={link.label}
              className={active ? "active" : ""}
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d={link.icon} />
              </svg>
              <span>{link.label}</span>
            </Link>
          );
        })}
      </nav>
      <div className="side-foot">
        <SyncFoot />
        <div className="row" style={{ marginTop: 4 }}>
          <ThemeToggle />
        </div>
        <div className="faint">Data from Strava and your files</div>
      </div>
    </aside>
  );
}

function Logo() {
  return (
    <svg aria-hidden viewBox="0 0 64 64">
      <rect width="64" height="64" rx="14" fill="var(--logo)" />
      <text
        x="32"
        y="32"
        dy="0.35em"
        textAnchor="middle"
        fontFamily="var(--sans)"
        fontSize="32"
        fontWeight="600"
        fill="#fff"
      >
        R
      </text>
    </svg>
  );
}

/** Who is signed in, how many rides are here, and a button to fetch new ones. */
function SyncFoot() {
  const { data: session, isPending } = useSession();
  const [count, setCount] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    const read = () =>
      listRides().then(
        (r) => live && setCount(r.length),
        () => live && setCount(0),
      );
    read();
    const unsubscribe = onLibraryChange(read);
    return () => {
      live = false;
      unsubscribe();
    };
  }, []);

  async function syncNow() {
    setBusy(true);
    // Strava first, so a ride it has just received comes down in the same press.
    // Without a Strava connection this fails, and the rest still applies.
    await fetch("/api/strava/sync", { method: "POST" }).catch(() => {});
    await syncQuietly();
    setBusy(false);
  }

  return (
    <>
      {session ? (
        <div className="truncate" style={{ color: "var(--text-primary)", fontWeight: 500 }}>
          {session.user.name}
        </div>
      ) : null}
      {count !== null ? (
        <div>
          {count.toLocaleString("en-GB")} ride{count === 1 ? "" : "s"} in this browser
        </div>
      ) : null}
      {isPending ? null : session ? (
        <button className="btn justify-center" onClick={syncNow} disabled={busy}>
          {busy ? "Syncing…" : "Sync now"}
        </button>
      ) : (
        <Link className="btn justify-center" href="/account">
          Sign in
        </Link>
      )}
    </>
  );
}
