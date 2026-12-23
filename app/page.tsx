"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ShareCard } from "@/components/ShareCard";
import { copyText, templates } from "@/lib/copy";
import { initials, type Ipo, type SourceKey } from "@/lib/ipos";

type Report = {
  source: SourceKey;
  ok: boolean;
  count: number;
  active: number;
  error?: string;
};

const STATUSES = [
  { key: "all", label: "All" },
  { key: "live", label: "Open" },
  { key: "upcoming", label: "Upcoming" },
  { key: "closed", label: "Closed" },
  { key: "listed", label: "Listed" },
] as const;

const BOARDS = [
  { key: "all", label: "All boards" },
  { key: "MAINBOARD", label: "Mainboard" },
  { key: "SME", label: "SME" },
] as const;

type Status = (typeof STATUSES)[number]["key"];
type Board = (typeof BOARDS)[number]["key"];

export default function Page() {
  const [ipos, setIpos] = useState<Ipo[]>([]);
  const [status, setStatus] = useState<Status>("all");
  const [board, setBoard] = useState<Board>("all");
  const [copied, setCopied] = useState<string | null>(null);
  const [menuFor, setMenuFor] = useState<number | null>(null);
  const [imageIpo, setImageIpo] = useState<Ipo | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [showGmp, setShowGmp] = useState(true);
  const [healthy, setHealthy] = useState(true);
  const [fallbackUsed, setFallbackUsed] = useState(false);
  const [activeSource, setActiveSource] = useState<SourceKey | null>(null);
  const [activeCount, setActiveCount] = useState(0);
  const [reports, setReports] = useState<Report[]>([]);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const retries = useRef(0);

  const load = useCallback(async (fresh = false) => {
    if (fresh) setRefreshing(true);
    setError("");
    try {
      // ?fresh busts the browser cache; the route re-checks every platform and fills gaps
      const res = await fetch(`/api/ipos${fresh ? `?fresh=${Date.now()}` : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const data: {
        ipos: Ipo[];
        healthy?: boolean;
        fallbackUsed?: boolean;
        activeSource?: SourceKey | null;
        activeCount?: number;
        reports?: Report[];
        error?: string;
        settings?: { showGmp: boolean };
      } = await res.json();
      setIpos(data.ipos);
      setHealthy(data.healthy ?? true);
      setFallbackUsed(data.fallbackUsed ?? false);
      setActiveSource(data.activeSource ?? null);
      setActiveCount(data.activeCount ?? 0);
      setReports(data.reports ?? []);
      if (data.settings) setShowGmp(data.settings.showGmp);
      if (data.ipos.length === 0) {
        retries.current += 1;
        setError(data.error || "No IPOs available from any platform right now.");
      } else {
        retries.current = 0;
      }
    } catch {
      retries.current += 1;
      setError("Couldn't load IPOs. Automatic fallback will retry shortly.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Automatic health check: re-verify displayed IPOs against all platforms.
  useEffect(() => {
    const verify = () => {
      retries.current = 0;
      void load(false);
    };
    const timer = setInterval(verify, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") verify();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [load]);

  useEffect(() => {
    if (loading || retries.current >= 5) return;
    if (ipos.length === 0 || (activeCount > 0 && !ipos.some((i) => i.status === "live"))) {
      const timer = setTimeout(() => void load(true), 4000);
      return () => clearTimeout(timer);
    }
  }, [ipos, activeCount, loading, load]);

  // Keep the client GMP setting in sync with the admin toggle without a reload.
  useEffect(() => {
    const poll = async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as { showGmp?: boolean };
        if (typeof data.showGmp === "boolean") setShowGmp(data.showGmp);
      } catch {
        // keep last known setting
      }
    };
    const timer = setInterval(poll, 30_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") void poll();
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (imageIpo && !dialog.open) dialog.showModal();
    if (!imageIpo && dialog.open) dialog.close();
  }, [imageIpo]);

  useEffect(() => {
    if (menuFor === null) return;
    const close = () => setMenuFor(null);
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor]);

  const visible = useMemo(
    () =>
      ipos.filter(
        (i) => (status === "all" || i.status === status) && (board === "all" || i.board === board),
      ),
    [ipos, status, board],
  );

  const count = (key: Status) =>
    key === "all" ? ipos.length : ipos.filter((i) => i.status === key).length;

  async function copy(ipo: Ipo, key: string, value: string) {
    const ok = await copyText(value);
    setMenuFor(null);
    if (ok) {
      setCopied(`${ipo.id}:${key}`);
      setTimeout(() => setCopied(null), 1500);
    }
  }

  return (
    <>
      <header className="site-header">
        <div className="shell header-inner">
          <a className="brand" href="/">
            IPO Studio
          </a>
          <div className="header-right">
            {!loading && !error && (
              <p className="header-live">
                <span />
                {count("live")} open now
              </p>
            )}
            <a className="btn ghost header-refresh" href="/portal" title="Broker portal">
              Portal
            </a>
            <a className="btn ghost header-refresh" href="/admin" title="Admin panel">
              Admin
            </a>
            <button
              className="btn ghost header-refresh"
              onClick={() => load(true)}
              disabled={refreshing || loading}
              title="Verify all platforms and refresh IPO data"
            >
              {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
      </header>

      <main className="shell">
        <section className="hero">
          <p className="eyebrow">Live IPO data · share-ready cards</p>
          <h1>Share IPOs, beautifully.</h1>
          <p className="hero-copy">
            Price bands{showGmp ? ", GMP" : ""} and dates for every open, upcoming and closed issue.
            Copy the details straight into WhatsApp, or make a pastel card with the company logo and
            download it.
          </p>
        </section>

        {fallbackUsed && (
          <p className="health-banner">
            Automatic source check: {activeSource ? `showing data from ${activeSource}` : "fallback platform active"}
            {!healthy ? " · some platforms were unreachable, retrying automatically" : ""}
            {reports.length > 0 && (
              <span className="health-details">
                {" "}
                ({reports.map((r) => `${r.source}: ${r.ok ? `${r.count} IPOs` : "offline"}`).join(" · ")})
              </span>
            )}
          </p>
        )}

        <section className="filters" aria-label="Filters">
          <div className="filter-row" role="group" aria-label="Status">
            {STATUSES.map((s) => (
              <button
                key={s.key}
                className={status === s.key ? "chip on" : "chip"}
                onClick={() => setStatus(s.key)}
                aria-pressed={status === s.key}
              >
                {s.label}
                <span className="count">{count(s.key)}</span>
              </button>
            ))}
          </div>
          <div className="filter-row" role="group" aria-label="Board">
            {BOARDS.map((b) => (
              <button
                key={b.key}
                className={board === b.key ? "chip small on" : "chip small"}
                onClick={() => setBoard(b.key)}
                aria-pressed={board === b.key}
              >
                {b.label}
              </button>
            ))}
          </div>
        </section>

        {loading && <p className="note">Loading…</p>}
        {error && <p className="note error">{error}</p>}

        <section className="grid" aria-label="IPOs">
          {visible.map((ipo) => (
            <article className="ipo-card" key={ipo.id}>
              <div className="ipo-top">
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
                <div className="ipo-heading">
                  <h2 className="ipo-name">{ipo.name}</h2>
                  <p className="ipo-sub">
                    <span className="tag">{ipo.board}</span>
                    <span className={`tag ${ipo.status}`}>{ipo.status === "live" ? "open" : ipo.status}</span>
                    {ipo.sources && ipo.sources.length > 1 && (
                      <span className="tag source" title="Verified across platforms">
                        verified
                      </span>
                    )}
                  </p>
                </div>
              </div>

              <dl className="ipo-stats">
                <div className="stat">
                  <dt>Price band</dt>
                  <dd>{ipo.priceBand}</dd>
                </div>
                {showGmp && (
                  <div className="stat accent">
                    <dt>GMP</dt>
                    <dd className={ipo.gmp != null && ipo.gmp < 0 ? "neg" : ""}>
                      {ipo.gmp != null ? `${ipo.gmp > 0 ? "+" : ""}₹${ipo.gmp}` : "-"}
                      {ipo.gmpPercent && <small> ({ipo.gmpPercent})</small>}
                    </dd>
                  </div>
                )}
                <div className="stat">
                  <dt>Lot size</dt>
                  <dd>{ipo.lot ? `${ipo.lot} shares` : "-"}</dd>
                </div>
                <div className="stat">
                  <dt>Min investment</dt>
                  <dd>{ipo.minInvestment}</dd>
                </div>
              </dl>

              <p className="ipo-dates">
                {ipo.open} → {ipo.close}
                {ipo.issueSize !== "-" && <span> · Issue {ipo.issueSize}</span>}
              </p>

              <div className="ipo-actions">
                <div className="menu-wrap">
                  <button
                    className="btn ghost"
                    onClick={() => setMenuFor(menuFor === ipo.id ? null : ipo.id)}
                    aria-expanded={menuFor === ipo.id}
                  >
                    {copied?.startsWith(`${ipo.id}:`) ? "Copied ✓" : "Copy ▾"}
                  </button>
                  {menuFor === ipo.id && (
                    <div className="menu" role="menu">
                      {templates.map((t) => (
                        <button key={t.key} onClick={() => copy(ipo, t.key, t.build(ipo, showGmp))}>
                          {t.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
                <button className="btn" onClick={() => setImageIpo(ipo)}>
                  Image
                </button>
              </div>
            </article>
          ))}
          {!loading && !error && visible.length === 0 && (
            <p className="note">Nothing matches that filter right now. Try another one.</p>
          )}
        </section>
      </main>

      <footer className="site-footer">
        <div className="shell footer-inner">
          {showGmp && <p>GMP is unofficial and not investment advice.</p>}
          <p>Cards are generated in your browser, so nothing gets uploaded.</p>
          <p>Designed by DEEP PAREKH</p>
        </div>
      </footer>

      <dialog
        className="card-dialog"
        ref={dialogRef}
        aria-label="IPO image card"
        onClose={() => setImageIpo(null)}
        onClick={(e) => {
          if (e.target === dialogRef.current) dialogRef.current?.close();
        }}
      >
        {imageIpo && (
          <div className="dialog-body">
            <button className="dialog-close" onClick={() => dialogRef.current?.close()} aria-label="Close">
              ×
            </button>
            <h3>{imageIpo.name}</h3>
            <ShareCard ipo={imageIpo} showGmp={showGmp} />
            <p className="note">{showGmp ? "GMP is unofficial, not investment advice." : "Not investment advice."}</p>
          </div>
        )}
      </dialog>
    </>
  );
}
