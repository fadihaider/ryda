import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const handleEvent = vi.fn(async () => undefined);
vi.mock("@/lib/strava/sync", () => ({ handleEvent }));
vi.mock("@/lib/strava/api", () => ({ RateLimitedError: class extends Error {} }));
vi.mock("next/server", () => ({ after: (work: () => unknown) => work() }));

const { GET, POST } = await import("./route");

const context = (secret: string) => ({ params: Promise.resolve({ secret }) });
const post = (secret: string, body: unknown) =>
  POST(
    new Request("https://x.test/hook", { method: "POST", body: JSON.stringify(body) }),
    context(secret),
  );
const event = { object_type: "athlete", owner_id: 1, subscription_id: 42 };

describe("strava webhook", () => {
  beforeEach(() => {
    handleEvent.mockClear();
    vi.stubEnv("STRAVA_WEBHOOK_SECRET", "right");
    vi.stubEnv("STRAVA_SUBSCRIPTION_ID", "42");
    vi.stubEnv("STRAVA_VERIFY_TOKEN", "verify");
  });
  afterEach(() => vi.unstubAllEnvs());

  it("accepts an event with the path secret and our subscription", async () => {
    expect((await post("right", event)).status).toBe(200);
    expect(handleEvent).toHaveBeenCalledOnce();
  });

  it("refuses a wrong secret, a wrong subscription, a missing one and a null body", async () => {
    const answers = await Promise.all([
      post("wrong", event),
      post("right", { ...event, subscription_id: 43 }),
      post("right", { object_type: "athlete", owner_id: 1 }),
      post("right", { ...event, subscription_id: [42] }),
      post("right", null),
    ]);
    expect(answers.map((r) => r.status)).toEqual([404, 404, 404, 404, 404]);
    expect(handleEvent).not.toHaveBeenCalled();
  });

  it("refuses everything when the deployment is not configured", async () => {
    vi.stubEnv("STRAVA_SUBSCRIPTION_ID", "");
    expect((await post("right", { ...event, subscription_id: "" })).status).toBe(404);
    vi.stubEnv("STRAVA_SUBSCRIPTION_ID", "42");
    vi.stubEnv("STRAVA_WEBHOOK_SECRET", "");
    expect((await post("", event)).status).toBe(404);
    expect(handleEvent).not.toHaveBeenCalled();
  });

  it("answers Strava's challenge only with both secrets right", async () => {
    const ask = (secret: string, token: string) =>
      GET(
        new Request(
          `https://x.test/hook?hub.mode=subscribe&hub.verify_token=${token}&hub.challenge=abc`,
        ),
        context(secret),
      );
    expect(await (await ask("right", "verify")).json()).toEqual({ "hub.challenge": "abc" });
    expect((await ask("wrong", "verify")).status).toBe(404);
    expect((await ask("right", "nope")).status).toBe(404);
  });
});
