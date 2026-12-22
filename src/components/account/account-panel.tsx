"use client";

import { useEffect, useState } from "react";
import { RiderForm } from "@/components/rider/rider-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { Card, Page, PageHeader, Segmented } from "@/components/ui";
import { signIn, signOut, signUp, useSession } from "@/lib/auth-client";
import { DEFAULT_SETTINGS, loadSettings, type RiderSettings } from "@/lib/rider-settings";
import { onLibraryChange } from "@/lib/store/library";
import { StravaPanel } from "./strava-panel";
import { SyncPanel } from "./sync-panel";

/**
 * Rider numbers, display, and everything that only makes sense once signed in.
 *
 * An account is optional on purpose. Rides parse and analyse entirely in the
 * browser and the app works with no account at all; signing in adds durability
 * and a second device, which is a different thing from being the price of entry.
 */
export function AccountPanel({ signUpOpen }: { signUpOpen: boolean }) {
  const { data: session, isPending } = useSession();

  // Server render must match the client's first paint, so start from defaults
  // and adopt the stored settings after mount.
  const [settings, setSettings] = useState<RiderSettings>(DEFAULT_SETTINGS);
  useEffect(() => {
    const read = () => setSettings(loadSettings());
    read();
    // A sync can bring settings changed on another device.
    return onLibraryChange(read);
  }, []);

  const rider = (
    <div className="stack">
      <Card title="Rider" hint="saved as you type">
        {settings.configured ? null : (
          <div className="notice">
            Until you set these, power is modelled against a default 75 kg rider, so every
            wattage on screen is a guess about someone else.
          </div>
        )}
        <RiderForm settings={settings} onChange={setSettings} />
      </Card>
    </div>
  );
  const account = (
    <div className="stack">
      <Card title="Display">
        <div className="field">
          <span style={{ fontWeight: 500 }}>Theme</span>
          <div className="row">
            <ThemeToggle className="btn small" />
          </div>
        </div>
      </Card>
      <Card title="Account">
        {isPending ? (
          <p className="muted" style={{ margin: 0 }}>Checking…</p>
        ) : session ? (
          <div className="row" style={{ justifyContent: "space-between" }}>
            <dl className="kv" style={{ margin: 0 }}>
              <dt>Signed in as</dt>
              <dd>{session.user.email}</dd>
            </dl>
            <button className="btn" onClick={() => signOut()}>
              Sign out
            </button>
          </div>
        ) : (
          <SignInForm signUpOpen={signUpOpen} />
        )}
        <div className="note">
          Rides live in this browser by default, so clearing site data loses them. An account
          keeps a copy on the server and is what the iOS app reads.
        </div>
      </Card>
      {session ? (
        <>
          <StravaPanel />
          <SyncPanel />
        </>
      ) : null}
    </div>
  );
  // Signed out, the form goes first so it is not buried under the rider form on a phone.
  const signedOut = !isPending && !session;

  return (
    <Page>
      <PageHeader title="Settings" />
      <div className="grid items-start min-[1240px]:grid-cols-2">
        {signedOut ? account : rider}
        {signedOut ? rider : account}
      </div>
    </Page>
  );
}

function SignInForm({ signUpOpen }: { signUpOpen: boolean }) {
  const [mode, setMode] = useState<"in" | "up">("in");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const result =
      mode === "in"
        ? await signIn.email({ email, password })
        : await signUp.email({ email, password, name: name || email });
    setBusy(false);
    if (result.error) setError(result.error.message ?? "That didn't work.");
  }

  return (
    <form onSubmit={submit}>
      {signUpOpen ? (
        <div className="field">
          <span style={{ fontWeight: 500 }}>Mode</span>
          <div className="row">
            <Segmented
              label="Mode"
              value={mode}
              onChange={setMode}
              options={[
                { value: "in", label: "Sign in" },
                { value: "up", label: "Create account" },
              ]}
            />
          </div>
        </div>
      ) : null}
      {mode === "up" ? (
        <div className="field">
          <label htmlFor="acc-name">Name</label>
          <input id="acc-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="acc-email">Email</label>
        <input
          id="acc-email"
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          autoComplete="email"
        />
      </div>
      <div className="field">
        <label htmlFor="acc-password">Password</label>
        <input
          id="acc-password"
          type="password"
          required
          minLength={10}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoComplete={mode === "in" ? "current-password" : "new-password"}
        />
        <div className="help">At least 10 characters.</div>
      </div>
      {error ? (
        <div className="notice error" style={{ marginTop: 12, marginBottom: 0 }}>
          {error}
        </div>
      ) : null}
      <div className="row" style={{ marginTop: 12 }}>
        <button type="submit" className="btn primary" disabled={busy}>
          {busy ? "…" : mode === "in" ? "Sign in" : "Create account"}
        </button>
      </div>
    </form>
  );
}
