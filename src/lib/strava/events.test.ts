import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * What a webhook event may change, when Strava says otherwise.
 *
 * The database is a recorder: these tests are about which writes are attempted.
 */
const writes: string[] = [];
const connection = {
  userId: "u1",
  athleteId: 7,
  accessToken: "token",
  refreshToken: "refresh",
  expiresAt: new Date(Date.now() + 3_600_000),
};

vi.mock("@/db", async () => {
  const schema = await import("@/db/schema");
  const { getTableName } = await import("drizzle-orm");
  const chain = (rows: unknown[]) => {
    const step: Record<string, unknown> = {
      then: (resolve: (v: unknown) => void) => resolve(rows),
    };
    for (const name of ["from", "where", "limit", "set", "values", "onConflictDoUpdate"]) {
      step[name] = () => step;
    }
    return step;
  };
  type Table = Parameters<typeof getTableName>[0];
  return {
    schema,
    db: {
      select: () => chain([{ ...connection }]),
      update: (t: Table) => (writes.push(`update ${getTableName(t)}`), chain([])),
      delete: (t: Table) => (writes.push(`delete ${getTableName(t)}`), chain([])),
      insert: (t: Table) => (writes.push(`insert ${getTableName(t)}`), chain([])),
    },
  };
});

const { handleEvent } = await import("./sync");

const strava = vi.fn<(url: string) => Response>();
const event = {
  object_type: "activity" as const,
  object_id: 99,
  aspect_type: "update" as const,
  owner_id: 7,
  subscription_id: 1,
  event_time: 0,
};
const deauthorise = {
  ...event,
  object_type: "athlete" as const,
  updates: { authorized: "false" },
};

describe("handleEvent checks every claim with Strava", () => {
  beforeEach(() => {
    writes.length = 0;
    vi.stubGlobal("fetch", async (url: URL | string) => strava(String(url)));
  });
  afterEach(() => vi.unstubAllGlobals());

  it("ignores a forged deauthorisation", async () => {
    strava.mockImplementation(() => Response.json({ id: 7 }));
    await handleEvent(deauthorise);
    expect(writes).toEqual([]);
  });

  it("forgets the connection when the token really is refused", async () => {
    strava.mockImplementation(() => new Response(null, { status: 401 }));
    await handleEvent(deauthorise);
    expect(writes).toEqual(["delete strava_activities", "delete strava_connections"]);
  });

  it("does not take a concurrent token refresh for a deauthorisation", async () => {
    strava.mockImplementation(() => {
      connection.refreshToken = "rotated by another request";
      return new Response(null, { status: 401 });
    });
    await handleEvent(deauthorise);
    expect(writes).toEqual([]);
  });

  it("does not take an outage for a deauthorisation", async () => {
    strava.mockImplementation(() => new Response(null, { status: 503 }));
    await expect(handleEvent(deauthorise)).rejects.toThrow();
    expect(writes).toEqual([]);
  });

  it("ignores a forged delete, and honours a real one", async () => {
    strava.mockImplementation(() => Response.json({ id: 99, name: "Still here" }));
    await handleEvent({ ...event, aspect_type: "delete" });
    expect(writes).toEqual([]);

    strava.mockImplementation(() => new Response(null, { status: 404 }));
    await handleEvent({ ...event, aspect_type: "delete" });
    expect(writes).toContain("delete rides");
  });

  it("will not import or rename from another athlete's activity", async () => {
    strava.mockImplementation(() => Response.json({ id: 99, name: "Theirs", athlete: { id: 8 } }));
    await handleEvent({ ...event, aspect_type: "create" });
    await handleEvent({ ...event, updates: { title: "Defaced" } });
    expect(writes).toEqual([]);
  });

  it("renames to what Strava says the title is", async () => {
    strava.mockImplementation(() => Response.json({ id: 99, name: "Real", athlete: { id: 7 } }));
    await handleEvent({ ...event, updates: { title: "Defaced" } });
    expect(writes).toEqual(["update rides"]);
  });
});
