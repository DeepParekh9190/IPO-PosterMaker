"use client";

import { useCallback, useEffect, useState } from "react";

type Session = {
  user: { id: number; email: string; name: string; role: string };
  tenant: { id: number; name: string; slug: string; plan: string; showGmp: boolean };
};

type Client = {
  id: number;
  clientCode: string;
  name: string;
  pan: string;
  dpId: string | null;
  bankName: string | null;
  upiId: string | null;
  phone: string | null;
  email: string | null;
};

type OfferDoc = {
  exchange: "NSE" | "BSE";
  type: string;
  label: string;
  url: string;
};

type IpoRow = {
  id: number;
  name: string;
  board: string;
  status: string;
  offerDocuments?: OfferDoc[];
  minPrice: number | null;
  maxPrice: number | null;
  lotSize: number | null;
  gmp: number | null;
  openDate: string | null;
  closeDate: string | null;
  source: string;
};

type BidRow = {
  id: number;
  clientId: number;
  ipoId: number;
  clientCode: string;
  clientName: string;
  clientUpi: string | null;
  ipoName: string;
  quantity: number;
  pricePerShare: number;
  cutOff: boolean;
  amount: number;
  category: string;
  status: string;
  upiStatus: string;
  mandate: {
    id: number;
    upiIntentUrl: string;
    status: string;
    reinitCount: number;
  } | null;
  document: { id: number; fileName: string } | null;
};

export default function PortalPage() {
  const [checking, setChecking] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [dbConfigured, setDbConfigured] = useState(true);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loginError, setLoginError] = useState("");
  const [loggingIn, setLoggingIn] = useState(false);

  const [clients, setClients] = useState<Client[]>([]);
  const [ipos, setIpos] = useState<IpoRow[]>([]);
  const [bids, setBids] = useState<BidRow[]>([]);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");

  const [form, setForm] = useState({
    clientCode: "",
    name: "",
    pan: "",
    dpId: "",
    bankName: "",
    upiId: "",
    phone: "",
    email: "",
  });
  const [importing, setImporting] = useState(false);
  const [bidForm, setBidForm] = useState({
    clientCode: "",
    ipoId: "",
    quantity: "",
    pricePerShare: "",
    cutOff: false,
  });
  const [docsFor, setDocsFor] = useState<{ ipoId: number; ipoName: string; documents: OfferDoc[] } | null>(null);

  const loadData = useCallback(async () => {
    const [c, i, b] = await Promise.all([
      fetch("/api/portal/clients", { cache: "no-store" }),
      fetch("/api/portal/ipos?active=1", { cache: "no-store" }),
      fetch("/api/portal/bids", { cache: "no-store" }),
    ]);
    if (c.ok) setClients(((await c.json()) as { clients: Client[] }).clients);
    if (i.ok) setIpos(((await i.json()) as { ipos: IpoRow[] }).ipos);
    if (b.ok) setBids(((await b.json()) as { bids: BidRow[] }).bids);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch("/api/portal/me", { cache: "no-store" });
        const data = (await res.json()) as Session & { authenticated: boolean; dbConfigured: boolean };
        if (cancelled) return;
        setDbConfigured(data.dbConfigured ?? true);
        if (data.authenticated) {
          setSession({ user: data.user, tenant: data.tenant });
          await loadData();
        }
      } catch {
        // stay on login
      } finally {
        if (!cancelled) setChecking(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [loadData]);

  async function login(e: React.FormEvent) {
    e.preventDefault();
    setLoggingIn(true);
    setLoginError("");
    try {
      const res = await fetch("/api/portal/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) {
        setLoginError(data.error || "Sign in failed");
        return;
      }
      setPassword("");
      const me = await fetch("/api/portal/me", { cache: "no-store" });
      const info = (await me.json()) as Session;
      setSession(info);
      await loadData();
    } catch {
      setLoginError("Could not reach the server");
    } finally {
      setLoggingIn(false);
    }
  }

  async function logout() {
    await fetch("/api/portal/logout", { method: "POST" });
    setSession(null);
    setClients([]);
    setIpos([]);
    setBids([]);
  }

  async function addClient(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    setError("");
    const res = await fetch("/api/portal/clients", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(form),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error || "Could not add client");
      return;
    }
    setForm({ clientCode: "", name: "", pan: "", dpId: "", bankName: "", upiId: "", phone: "", email: "" });
    setMessage("Client added.");
    await loadData();
  }

  async function importCsv(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setImporting(true);
    setMessage("");
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/portal/clients/import", { method: "POST", body });
      const data = (await res.json()) as {
        imported?: number;
        skipped?: number;
        errors?: string[];
        error?: string;
      };
      if (!res.ok) {
        setError(data.error || data.errors?.join(" ") || "Import failed");
        return;
      }
      setMessage(`Imported ${data.imported ?? 0} clients, skipped ${data.skipped ?? 0} duplicates.`);
      if (data.errors?.length) setError(data.errors.slice(0, 3).join(" "));
      await loadData();
    } catch {
      setError("Could not upload CSV");
    } finally {
      setImporting(false);
      e.target.value = "";
    }
  }

  async function action(path: string, body: unknown, label: string) {
    setBusy(label);
    setMessage("");
    setError("");
    try {
      const res = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = (await res.json()) as { error?: string; [k: string]: unknown };
      if (!res.ok) {
        setError(data.error || `${label} failed`);
        return null;
      }
      await loadData();
      return data;
    } catch {
      setError("Could not reach the server");
      return null;
    } finally {
      setBusy("");
    }
  }

  async function addBid(e: React.FormEvent) {
    e.preventDefault();
    const result = await action("/api/portal/bids", bidForm, "Adding bid");
    if (result) {
      setMessage("Bid saved.");
      setBidForm({ ...bidForm, quantity: "", pricePerShare: "" });
    }
  }

  async function importBids(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy("import-bids");
    setMessage("");
    setError("");
    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch("/api/portal/bids/import", { method: "POST", body });
      const data = (await res.json()) as { imported?: number; errors?: string[]; error?: string };
      if (!res.ok) setError(data.error || data.errors?.join(" ") || "Import failed");
      else {
        setMessage(`Imported ${data.imported ?? 0} bids.`);
        if (data.errors?.length) setError(data.errors.slice(0, 3).join(" "));
        await loadData();
      }
    } finally {
      setBusy("");
      e.target.value = "";
    }
  }

  async function showOfficialForms(ipoId: number, ipoName: string) {
    setMessage("");
    setError("");
    try {
      const res = await fetch(`/api/portal/documents?ipoId=${ipoId}`, { cache: "no-store" });
      const data = (await res.json()) as { documents?: OfferDoc[]; error?: string };
      if (!res.ok) {
        setError(data.error || "Could not load official forms");
        return;
      }
      setDocsFor({ ipoId, ipoName, documents: data.documents ?? [] });
    } catch {
      setError("Could not reach the server");
    }
  }

  if (checking) {
    return (
      <main className="shell admin-shell">
        <p className="note">Loading broker portal…</p>
      </main>
    );
  }

  if (!dbConfigured) {
    return (
      <main className="shell admin-shell">
        <div className="admin-card admin-login">
          <a className="brand" href="/">IPO Studio</a>
          <h1>Broker portal</h1>
          <p className="admin-warning">DATABASE_URL is not set. Connect Neon in .env.local to enable the portal.</p>
        </div>
      </main>
    );
  }

  if (!session) {
    return (
      <main className="shell admin-shell">
        <div className="admin-card admin-login">
          <a className="brand" href="/">IPO Studio</a>
          <h1>Broker portal</h1>
          <p className="note">Sign in to manage your client master, IPO list and bidding workspace.</p>
          <form onSubmit={login} className="admin-form">
            <label className="field">
              <span className="editor-label">Email</span>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="broker@yourfirm.com"
                autoComplete="username"
                required
              />
            </label>
            <label className="field">
              <span className="editor-label">Password</span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Password"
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

  return (
    <main className="shell admin-shell">
      <header className="admin-header">
        <div>
          <a className="brand" href="/">IPO Studio</a>
          <h1>{session.tenant.name}</h1>
          <p className="note">
            {session.user.email} · <span className="tag">{session.user.role.replace("_", " ")}</span> · Plan:{" "}
            {session.tenant.plan}
          </p>
        </div>
        <div className="admin-header-actions">
          <a className="btn ghost" href="/">Public site</a>
          <button className="btn ghost" onClick={logout}>Sign out</button>
        </div>
      </header>

      <section className="portal-metrics">
        <div className="admin-card">
          <span className="editor-label">Client master</span>
          <h2>{clients.length} clients</h2>
        </div>
        <div className="admin-card">
          <span className="editor-label">Live IPOs (Neon)</span>
          <h2>{ipos.length} open</h2>
        </div>
        <div className="admin-card">
          <span className="editor-label">Bids submitted</span>
          <h2>{bids.length} bids</h2>
        </div>
        <div className="admin-card">
          <span className="editor-label">GMP visibility</span>
          <h2>{session.tenant.showGmp ? "Visible" : "Hidden"}</h2>
        </div>
      </section>

      {message && <p className="admin-success">{message}</p>}
      {error && <p className="note error">{error}</p>}

      <section className="admin-card">
        <div className="admin-section-head">
          <div>
            <span className="editor-label">Client master · tenant isolated</span>
            <h2>Clients ({clients.length})</h2>
          </div>
          <div className="admin-header-actions">
            <a className="btn ghost" href="/api/portal/clients/sample-csv">Sample CSV</a>
            <label className="btn ghost file-upload">
              {importing ? "Importing…" : "Import CSV"}
              <input type="file" accept=".csv,text/csv" hidden onChange={importCsv} disabled={importing} />
            </label>
          </div>
        </div>

        <form onSubmit={addClient} className="portal-form">
          <label className="field"><span className="editor-label">Client code</span><input value={form.clientCode} onChange={(e) => setForm({ ...form, clientCode: e.target.value })} placeholder="C1001" required /></label>
          <label className="field"><span className="editor-label">Name</span><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Full name" required /></label>
          <label className="field"><span className="editor-label">PAN</span><input value={form.pan} onChange={(e) => setForm({ ...form, pan: e.target.value.toUpperCase() })} placeholder="ABCDE1234F" maxLength={10} required /></label>
          <label className="field"><span className="editor-label">UPI ID</span><input value={form.upiId} onChange={(e) => setForm({ ...form, upiId: e.target.value })} placeholder="name@bank" /></label>
          <label className="field"><span className="editor-label">DP ID</span><input value={form.dpId} onChange={(e) => setForm({ ...form, dpId: e.target.value })} placeholder="DP1234" /></label>
          <button className="btn" type="submit">Add client</button>
        </form>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Code</th><th>Name</th><th>PAN</th><th>UPI ID</th><th>DP ID</th><th>Bank</th></tr>
            </thead>
            <tbody>
              {clients.map((c) => (
                <tr key={c.id}>
                  <td><strong>{c.clientCode}</strong></td>
                  <td>{c.name}</td>
                  <td>{c.pan}</td>
                  <td>{c.upiId || "-"}</td>
                  <td>{c.dpId || "-"}</td>
                  <td>{c.bankName || "-"}</td>
                </tr>
              ))}
              {clients.length === 0 && (
                <tr><td colSpan={6} className="admin-detail">No clients yet. Add one above or import a CSV.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <section className="admin-card">
        <div className="admin-section-head">
          <div>
            <span className="editor-label">Bidding · ASBA forms · UPI intent</span>
            <h2>Bids ({bids.length})</h2>
          </div>
          <div className="admin-header-actions">
            <a className="btn ghost" href="/api/portal/bids/sample-csv">Bid sample CSV</a>
            <a className="btn ghost" href="/api/portal/bids/export">Export CSV</a>
            <label className="btn ghost file-upload">
              {busy === "import-bids" ? "Importing…" : "Upload bids CSV"}
              <input type="file" accept=".csv,text/csv" hidden onChange={importBids} disabled={busy !== ""} />
            </label>
          </div>
        </div>

        <form onSubmit={addBid} className="portal-form">
          <label className="field">
            <span className="editor-label">Client</span>
            <select value={bidForm.clientCode} onChange={(e) => setBidForm({ ...bidForm, clientCode: e.target.value })} required>
              <option value="">Select client</option>
              {clients.map((c) => <option key={c.id} value={c.clientCode}>{c.clientCode} · {c.name}</option>)}
            </select>
          </label>
          <label className="field">
            <span className="editor-label">IPO</span>
            <select value={bidForm.ipoId} onChange={(e) => setBidForm({ ...bidForm, ipoId: e.target.value })} required>
              <option value="">Select IPO</option>
              {ipos.map((i) => <option key={i.id} value={String(i.id)}>{i.name}</option>)}
            </select>
          </label>
          <label className="field"><span className="editor-label">Quantity</span><input type="number" min={1} value={bidForm.quantity} onChange={(e) => setBidForm({ ...bidForm, quantity: e.target.value })} placeholder="210" required /></label>
          <label className="field"><span className="editor-label">Price / share</span><input type="number" min={1} disabled={bidForm.cutOff} value={bidForm.pricePerShare} onChange={(e) => setBidForm({ ...bidForm, pricePerShare: e.target.value })} placeholder={bidForm.cutOff ? "Cut-off" : "142"} /></label>
          <label className="toggle portal-cutoff"><input type="checkbox" checked={bidForm.cutOff} onChange={(e) => setBidForm({ ...bidForm, cutOff: e.target.checked })} />Cut-off</label>
          <button className="btn" type="submit" disabled={busy !== ""}>Save bid</button>
        </form>

        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Client</th><th>IPO</th><th>Qty × Price</th><th>Amount</th><th>UPI</th><th>Actions</th></tr>
            </thead>
            <tbody>
              {bids.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.clientCode}</strong><br /><span className="admin-detail">{b.clientName}</span></td>
                  <td>{b.ipoName}</td>
                  <td>{b.quantity} × Rs.{b.pricePerShare}{b.cutOff ? " (cut-off)" : ""}</td>
                  <td>Rs.{b.amount.toLocaleString("en-IN")}</td>
                  <td>
                    <select
                      className="status-select"
                      value={b.mandate?.status || "none"}
                      disabled={!b.mandate}
                      onChange={(e) =>
                        b.mandate && action(`/api/portal/mandates/${b.mandate.id}`, { status: e.target.value }, "Updating UPI status")
                      }
                    >
                      <option value="none">no intent</option>
                      <option value="pending">pending</option>
                      <option value="blocked">blocked</option>
                      <option value="approved">approved</option>
                      <option value="failed">failed</option>
                      <option value="rejected">rejected</option>
                    </select>
                  </td>
                  <td>
                    <div className="admin-header-actions">
                      <button
                        className="btn ghost small-btn"
                        disabled={busy !== ""}
                        onClick={async () => {
                          const res = await action("/api/portal/asba/generate", { bidId: b.id }, "Generating PDF");
                          if (res?.downloadUrl) window.open(String(res.downloadUrl), "_blank");
                        }}
                      >
                        {b.document ? "ASBA PDF ↻" : "ASBA PDF"}
                      </button>
                      <button
                        className="btn ghost small-btn"
                        disabled={busy !== "" || !b.clientUpi}
                        title={b.clientUpi ? `UPI: ${b.clientUpi}` : "Client has no UPI ID"}
                        onClick={async () => {
                          const res = await action("/api/portal/mandates", { bidId: b.id }, "Creating UPI intent");
                          const url = (res?.mandate as { upiIntentUrl?: string } | undefined)?.upiIntentUrl;
                          if (url) window.open(url, "_blank");
                        }}
                      >
                        {b.mandate ? `UPI (${b.mandate.reinitCount + 1})` : "UPI intent"}
                      </button>
                      <button className="btn ghost small-btn" onClick={() => showOfficialForms(b.ipoId, b.ipoName)}>
                        Official forms
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {bids.length === 0 && (
                <tr><td colSpan={6} className="admin-detail">No bids yet. Add one above or upload a bids CSV.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        <p className="editor-hint">
          UPI intent opens a collect request in the client&apos;s own UPI app for approval. No UPI PIN is collected or stored.
          Automated mandate initiation requires a licensed PSP / sponsor bank with client consent.
        </p>
      </section>

      <section className="admin-card">
        <div className="admin-section-head">
          <div>
            <span className="editor-label">Shared IPO catalogue · synced from platforms into Neon</span>
            <h2>Active IPOs ({ipos.length})</h2>
          </div>
          <button className="btn ghost" onClick={loadData}>Re-check</button>
        </div>
        <div className="admin-table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Company</th><th>Board</th><th>Price band</th><th>Lot</th>{session.tenant.showGmp && <th>GMP</th>}<th>Open → Close</th><th>Official forms</th><th>Source</th></tr>
            </thead>
            <tbody>
              {ipos.map((i) => (
                <tr key={i.id}>
                  <td><strong>{i.name}</strong></td>
                  <td>{i.board}</td>
                  <td>{i.minPrice && i.maxPrice ? `₹${i.minPrice} – ₹${i.maxPrice}` : i.maxPrice ? `₹${i.maxPrice}` : "TBA"}</td>
                  <td>{i.lotSize ?? "-"}</td>
                  {session.tenant.showGmp && <td>{i.gmp != null ? `₹${i.gmp}` : "-"}</td>}
                  <td>{i.openDate || "-"} → {i.closeDate || "-"}</td>
                  <td>
                    {(i.offerDocuments ?? []).length > 0 ? (
                      <button className="link-btn" onClick={() => showOfficialForms(i.id, i.name)}>
                        {i.offerDocuments!.length} PDFs (NSE/BSE)
                      </button>
                    ) : (
                      "-"
                    )}
                  </td>
                  <td>{i.source}</td>
                </tr>
              ))}
              {ipos.length === 0 && (
                <tr><td colSpan={8} className="admin-detail">No active IPOs synced yet.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {docsFor && (
        <section className="admin-card">
          <div className="admin-section-head">
            <div>
              <span className="editor-label">Official exchange offer documents · fetched from NSE &amp; BSE</span>
              <h2>{docsFor.ipoName}</h2>
            </div>
            <button className="btn ghost" onClick={() => setDocsFor(null)}>Close</button>
          </div>
          {docsFor.documents.length === 0 ? (
            <p className="note">No official NSE/BSE PDFs matched this IPO yet. Re-run the sync to refresh documents.</p>
          ) : (
            <div className="official-docs">
              {docsFor.documents.map((doc) => (
                <a key={doc.url} className="btn ghost official-doc" href={doc.url} target="_blank" rel="noopener noreferrer">
                  <span className="tag">{doc.exchange}</span>
                  {doc.label} ↗
                </a>
              ))}
            </div>
          )}
        </section>
      )}
    </main>
  );
}
