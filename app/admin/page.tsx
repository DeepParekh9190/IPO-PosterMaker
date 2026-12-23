"use client";

import { useCallback, useEffect, useState } from "react";
import { initials, type Ipo, type SourceKey } from "@/lib/ipos";

type Report = {
  source: SourceKey;
  ok: boolean;
  count: number;
  active: number;
  error?: string;
  durationMs: number;
  checkedAt: string;
};

type FeedInfo = {
  ipos: Ipo[];
  healthy: boolean;
  fallbackUsed: boolean;
  activeSource: SourceKey | null;
  reports: Report[];
  fetchedAt: string;
  error?: string;
  resetCount?: number;
};

export default function AdminPage() {
  const [authState, setAuthState] = useState<"checking" | "authed" | "locked">("checking");
  const [defaultPassword, setDefaultPassword] = useState(false);
  const [available, setAvailable] = useState(true);
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [showGmp, setShowGmp] = useState(true);
  const [settingsError, setSettingsError] = useState("");
  const [savingToggle, setSavingToggle] = useState(false);

  const [resetting, setResetting] = useState(false);
  const [resetMessage, setResetMessage] = useState("");
  const [resetError, setResetError] = useState("");
  const [feed, setFeed] = useState<FeedInfo | null>(null);

  const loadFeed = useCallback(async () => {
    try {
      const res = await fetch("/api/ipos?fresh=1", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as FeedInfo & { settings?: { showGmp: boolean } };
      setFeed(data);
      if (data.settings) setShowGmp(data.settings.showGmp);
    } catch {
      // keep previous view
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/admin/login", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          authenticated: boolean;
          defaultPassword: boolean;
          available: boolean;
        };
        if (cancelled) return;
        setDefaultPassword(Boolean(data.defaultPassword));
        setAvailable(data.available ?? true);
        if (data.authenticated) {
          setAuthState("authed");
          await loadFeed();
          const settingsRes = await fetch("/api/admin/settings", { cache: "no-store" });
          if (settingsRes.ok) {
            const settings = (await settingsRes.json()) as { showGmp?: boolean };
            if (typeof settings.showGmp === "boolean") setShowGmp(settings.showGmp);
          }
        } else {
          setAuthState("locked");
        }
      } catch {
        if (!cancelled) setAuthState("locked");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadFeed]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLoginError(data.error || "Could not sign in");
        return;
      }
      setPassword("");
      setAuthState("authed");
      await loadFeed();
      const settingsRes = await fetch("/api/admin/settings", { cache: "no-store" });
      if (settingsRes.ok) {
        const settings = (await settingsRes.json()) as { showGmp?: boolean };
        if (typeof settings.showGmp === "boolean") setShowGmp(settings.showGmp);
      }
    } catch {
      setLoginError("Could not reach the server");
    } finally {
      setLoggingIn(false);
    }
  }

  async function logout() {
    await fetch("/api/admin/logout", { method: "POST" });
    setAuthState("locked");
    setFeed(null);
  }

  async function resetPlatform() {
    setResetting(true);
    setResetMessage("");
    setResetError("");
    try {
      const res = await fetch("/api/admin/reset", { method: "POST" });
      const data = (await res.json()) as FeedInfo & { error?: string; activeCount?: number; totalCount?: number };
      if (!res.ok) {
        setResetError(data.error || "Reset failed");
        return;
      }
      setFeed(data);
      setResetMessage(
        `Platform reset complete. Fetched ${data.activeCount ?? 0} active IPOs out of ${data.totalCount ?? 0} total.`,
      );
    } catch {
      setResetError("Could not reach the server");
    } finally {
      setResetting(false);
    }
  }

  async function toggleGmp() {
    setSavingToggle(true);
    setSettingsError("");
    try {
      const res = await fetch("/api/admin/settings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ showGmp: !showGmp }),
      });
      const data = (await res.json()) as { showGmp?: boolean; error?: string };
      if (!res.ok || typeof data.showGmp !== "boolean") {
        setSettingsError(data.error || "Could not save setting");
        return;
      }
      setShowGmp(data.showGmp);
    } catch {
      setSettingsError("Could not reach the server");
    } finally {
      setSavingToggle(false);
    }
  }

  if (authState === "checking") {
    return (
      <main className="shell admin-shell">
        <p className="note">Checking admin session…</p>
      </main>
    );
  }

  if (authState === "locked") {
    return (
      <main className="shell admin-shell">
        <div className="admin-card admin-login">
          <a className="brand" href="/">
            IPO Studio
          </a>
          <h1>Admin</h1>
          <p className="note">Sign in to reset IPO platforms and control client settings.</p>
          {!available && (
            <p className="admin-warning">
              Admin is disabled. Set <code>ADMIN_PASSWORD</code> in your environment variables and restart.
            </p>
          )}
          {defaultPassword && (
            <p className="admin-warning">
              Development default password is <code>190905</code>. Set <code>ADMIN_PASSWORD</code> before deploying.
            </p>
          )}
          <form onSubmit={login} className="admin-form">
            <label className="field">
              <span className="editor-label">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Admin password"
                autoComplete="current-password"
                required
              />
            </label>
            <button className="btn" type="submit" disabled={loggingIn}>
              {loggingIn ? "Signing in…" : "Sign in"}
            </button>
            {loginError && <p className="note error">{loginError}</p>}
          </form>
        </div>
      </main>
    );
  }

  const active = (feed?.ipos ?? []).filter((i) => i.status === "live" || i.status === "open");

  return (
    <main className="shell admin-shell">
      <header className="admin-header">
        <div>
          <a className="brand" href="/">
            IPO Studio
          </a>
          <h1>Admin controls</h1>
          <p className="note">Automatic verification, platform reset and client display settings.</p>
        </div>
        <div className="admin-header-actions">
          <a className="btn ghost" href="/portal">
            Broker portal
          </a>
          <a className="btn ghost" href="/">
            View client
          </a>
          <button className="btn ghost" onClick={logout}>
            Sign out
          </button>
        </div>
      </header>

      {defaultPassword && (
        <p className="admin-warning">
          Using the development default password (<code>190905</code>). Set <code>ADMIN_PASSWORD</code> before deploying.
        </p>
      )}

      <section className="admin-grid">
        <div className="admin-card">
          <span className="editor-label">Automatic source check</span>
          <h2>Reset platform &amp; show active IPOs</h2>
          <p className="note">
            Clears cached data and source state, re-fetches from every platform (IPO Premium, IPO Watch, NSE),
            merges missing IPOs and shows all currently open issues.
          </p>
          <button className="btn admin-primary" onClick={resetPlatform} disabled={resetting}>
            {resetting ? "Resetting & fetching…" : "Reset platform & fetch active IPOs"}
          </button>
          {resetMessage && <p className="admin-success">{resetMessage}</p>}
          {resetError && <p className="note error">{resetError}</p>}
          {feed && (
            <p className="note admin-meta">
              Active: {active.length} · Total: {feed.ipos.length} · Source: {feed.activeSource ?? "none"} ·
              Fallback: {feed.fallbackUsed ? "yes" : "no"} · Last check: {new Date(feed.fetchedAt).toLocaleString()}
            </p>
          )}
        </div>

        <div className="admin-card">
          <span className="editor-label">Client display</span>
          <h2>GMP visibility</h2>
          <p className="note">
            Controls whether GMP appears on client IPO cards, poster cards and copy templates for all visitors.
          </p>
          <button
            className={`admin-toggle ${showGmp ? "on" : "off"}`}
            role="switch"
            aria-checked={showGmp}
            onClick={toggleGmp}
            disabled={savingToggle}
          >
            <span className="admin-toggle-track">
              <span className="admin-toggle-thumb" />
            </span>
            <span>
              Show GMP on client: <strong>{showGmp ? "ON" : "OFF"}</strong>
            </span>
          </button>
          {savingToggle && <p className="note">Saving…</p>}
          {settingsError && <p className="note error">{settingsError}</p>}
          <p className="admin-meta note">Visitors pick up changes within 30 seconds or on their next refresh.</p>
        </div>
      </section>

      {feed && (
        <section className="admin-card">
          <div className="admin-section-head">
            <div>
              <span className="editor-label">Platform health</span>
              <h2>Source check results</h2>
            </div>
            <span className={`tag ${feed.healthy ? "live" : "closed"}`}>
              {feed.healthy ? "healthy" : "degraded"}
            </span>
          </div>
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>Platform</th>
                  <th>Status</th>
                  <th>IPOs</th>
                  <th>Active</th>
                  <th>Time</th>
                  <th>Detail</th>
                </tr>
              </thead>
              <tbody>
                {feed.reports.map((r) => (
                  <tr key={r.source}>
                    <td><strong>{r.source}</strong></td>
                    <td>
                      <span className={`tag ${r.ok ? "live" : "closed"}`}>{r.ok ? "online" : "offline"}</span>
                    </td>
                    <td>{r.count}</td>
                    <td>{r.active}</td>
                    <td>{r.durationMs} ms</td>
                    <td className="admin-detail">{r.error || "ok"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {feed && (
        <section className="admin-card">
          <div className="admin-section-head">
            <div>
              <span className="editor-label">Active issues</span>
              <h2>Currently open IPOs ({active.length})</h2>
            </div>
            <button className="btn ghost" onClick={loadFeed} disabled={resetting}>
              Re-check
            </button>
          </div>
          {active.length === 0 ? (
            <p className="note">No open IPOs reported right now.</p>
          ) : (
            <div className="admin-ipo-list">
              {active.map((ipo) => (
                <article className="admin-ipo" key={ipo.id}>
                  <span className="ipo-logo">
                    <span>{initials(ipo.name)}</span>
                    {ipo.logo && (
                      <img
                        src={ipo.logo}
                        alt=""
                        loading="lazy"
                        onError={(e) => {
                          e.currentTarget.style.display = "none";
                        }}
                      />
                    )}
                  </span>
                  <div className="admin-ipo-body">
                    <div className="admin-ipo-title">
                      <strong>{ipo.name}</strong>
                      <span className="tag">{ipo.board}</span>
                      <span className="tag live">open</span>
                    </div>
                    <p className="ipo-dates">
                      {ipo.priceBand} · Lot {ipo.lot ?? "-"} · {ipo.open} → {ipo.close}
                      {showGmp && ipo.gmp != null && ` · GMP +₹${ipo.gmp} (${ipo.gmpPercent})`}
                    </p>
                    <p className="admin-meta note">Sources: {(ipo.sources ?? [ipo.source ?? "unknown"]).join(", ")}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
          {feed.error && <p className="note error">{feed.error}</p>}
        </section>
      )}
    </main>
  );
}
