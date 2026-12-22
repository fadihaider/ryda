import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { RateLimitedError } from "@/lib/strava/api";
import { handleEvent, type StravaEvent } from "@/lib/strava/sync";

export const maxDuration = 60;

/**
 * Strava's push subscription callback.
 *
 * Strava does not sign events, and a rider's athlete id is public, so anyone
 * who can reach this route can claim anything about any rider. Three things
 * stand in for a signature:
 * - the last path segment is a random secret only Strava was given;
 * - the event must name our subscription;
 * - `handleEvent` treats an event as a hint, and checks with Strava before it
 *   changes anything.
 *
 * Every refusal is the same 404, so probing learns nothing.
 *
 * Strava wants a 200 within two seconds and retries up to three times, so the
 * response goes first and the work runs after it.
 */

type Context = { params: Promise<{ secret: string }> };

const refused = () => new Response("Not found", { status: 404 });

/** Constant-time, and closed when the expected value is not configured. */
function matches(given: string | null, expected: string | undefined): boolean {
  if (!given || !expected) return false;
  const digest = (s: string) => createHash("sha256").update(s).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

/** Subscription validation: echo the challenge if the verify token matches. */
export async function GET(request: Request, { params }: Context) {
  const query = new URL(request.url).searchParams;
  if (
    !matches((await params).secret, process.env.STRAVA_WEBHOOK_SECRET) ||
    query.get("hub.mode") !== "subscribe" ||
    !matches(query.get("hub.verify_token"), process.env.STRAVA_VERIFY_TOKEN)
  ) {
    return refused();
  }
  return Response.json({ "hub.challenge": query.get("hub.challenge") });
}

export async function POST(request: Request, { params }: Context) {
  if (!matches((await params).secret, process.env.STRAVA_WEBHOOK_SECRET)) return refused();

  let event: StravaEvent | null;
  try {
    event = (await request.json()) as StravaEvent | null;
  } catch {
    return refused();
  }
  if (
    !Number.isSafeInteger(event?.subscription_id) ||
    !matches(String(event!.subscription_id), process.env.STRAVA_SUBSCRIPTION_ID)
  ) {
    return refused();
  }

  const accepted = event!;
  after(async () => {
    // Strava has had its 200 and will not send this again, so a passing outage
    // is waited out here. A new ride missed anyway arrives with the daily job.
    for (const wait of [2_000, 10_000, 0]) {
      try {
        return await handleEvent(accepted);
      } catch (e) {
        if (wait === 0 || e instanceof RateLimitedError) {
          console.error("strava webhook event failed", accepted, e);
          return;
        }
        await new Promise((resolve) => setTimeout(resolve, wait));
      }
    }
  });
  return Response.json({ received: true });
}
