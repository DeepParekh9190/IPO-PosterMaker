import {
  fmtDate,
  inr,
  logoToken,
  normalize,
  parseLogoToken,
  parsePriceBand,
  priceBandText,
  sourceId,
  toIsoDate,
  type Ipo,
  type RawIpo,
  type SourceKey,
} from "./ipos.ts";

export type SourceReport = {
  source: SourceKey;
  ok: boolean;
  count: number;
  active: number;
  error?: string;
  durationMs: number;
  checkedAt: string;
};

export type SourceOutcome = {
  report: SourceReport;
  ipos: Ipo[];
};

const BROWSER_HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  accept: "*/*",
  "accept-language": "en-US,en;q=0.9",
};

async function getText(url: string, accept = "*/*", referer?: string): Promise<string> {
  const res = await fetch(url, {
    headers: { ...BROWSER_HEADERS, accept, ...(referer ? { referer } : {}) },
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.text();
}

export function activeIpos(ipos: Ipo[]): Ipo[] {
  const today = new Date().toISOString().slice(0, 10);
  return ipos.filter((i) => {
    if (i.status === "live" || i.status === "open") return true;
    if (i.status !== "unknown" && i.status !== "upcoming") return false;
    const open = formattedDateToIso(i.open);
    const close = formattedDateToIso(i.close);
    return Boolean(open && close && open <= today && today <= close);
  });
}

/** Reverse of fmtDate, e.g. "22 Dec 2026" -> "2026-12-22". */
export function formattedDateToIso(value: string): string | null {
  if (!value || value === "-") return null;
  return toIsoDate(value.split(" ").reverse().join("-"));
}

/** Stable dedupe key: company name + board, ignoring legal suffixes and punctuation. */
export function ipoKey(ipo: Ipo): string {
  const clean = ipo.name
    .toLowerCase()
    .replace(/\b(limited|ltd\.?|private|pvt\.?|company|co\.?|india)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
  return `${clean}|${ipo.board}`;
}

export function normalizeGmp(gmp: number | null, maxPrice: number | null, pct?: number | null): {
  gmp: number | null;
  gmpPercent: string | null;
} {
  if (gmp == null || !Number.isFinite(gmp)) return { gmp: null, gmpPercent: null };
  const percent = maxPrice && maxPrice > 0 ? (gmp / maxPrice) * 100 : pct != null ? pct : null;
  return {
    gmp,
    gmpPercent: percent != null && Number.isFinite(percent) ? `${percent.toFixed(1)}%` : null,
  };
}

function statusFrom(value: string | null | undefined): string {
  const s = (value || "unknown").toLowerCase().trim();
  if (s === "open" || s === "active" || s === "live") return "live";
  if (s === "upcoming") return "upcoming";
  if (s === "listed") return "listed";
  if (s === "closed") return "closed";
  return s || "unknown";
}

/** Merge results from all platforms, preferring higher-priority sources and filling blanks from others. */
export function mergeIpos(groups: Ipo[][]): Ipo[] {
  const byKey = new Map<string, Ipo>();

  for (const group of groups) {
    for (const ipo of group) {
      const key = ipoKey(ipo);
      const existing = byKey.get(key);
      if (!existing) {
        byKey.set(key, { ...ipo, sources: [...(ipo.sources ?? [ipo.source ?? "ipopremium"])] });
        continue;
      }
      const mergedSources = Array.from(new Set([...(existing.sources ?? []), ...(ipo.sources ?? [])]));
      const useBandMax = parsePriceBand(existing.priceBand).max ?? parsePriceBand(ipo.priceBand).max;
      const lot = existing.lot ?? ipo.lot;
      const recomputed = existing.gmp ?? ipo.gmp;
      const fallbackPct = existing.gmpPercent ?? ipo.gmpPercent;
      const hasExistingPrice = existing.priceBand !== "TBA" && existing.priceBand !== "-";

      byKey.set(key, {
        ...existing,
        priceBand: hasExistingPrice ? existing.priceBand : ipo.priceBand,
        lot,
        minInvestment:
          existing.minInvestment !== "-" ? existing.minInvestment : lot && useBandMax ? inr(lot * useBandMax) : ipo.minInvestment,
        gmp: recomputed,
        gmpPercent:
          recomputed != null && useBandMax
            ? `${((recomputed / useBandMax) * 100).toFixed(1)}%`
            : fallbackPct,
        issueSize: existing.issueSize !== "-" ? existing.issueSize : ipo.issueSize,
        open: existing.open !== "-" ? existing.open : ipo.open,
        close: existing.close !== "-" ? existing.close : ipo.close,
        allotment: existing.allotment !== "-" ? existing.allotment : ipo.allotment,
        listing: existing.listing !== "-" ? existing.listing : ipo.listing,
        logo: existing.logo && existing.logo !== "" ? existing.logo : ipo.logo,
        logoSource: existing.logoSource || ipo.logoSource,
        sourceUrl: existing.sourceUrl || ipo.sourceUrl,
        sources: mergedSources,
      });
    }
  }

  const rank: Record<string, number> = { live: 0, upcoming: 1, unknown: 2, closed: 3, listed: 4 };
  return [...byKey.values()].sort(
    (a, b) =>
      (rank[a.status] ?? 9) - (rank[b.status] ?? 9) ||
      (formattedDateToIso(a.open) || "9999").localeCompare(formattedDateToIso(b.open) || "9999") ||
      a.name.localeCompare(b.name),
  );
}

export async function fetchIpoPremium(): Promise<SourceOutcome> {
  const started = Date.now();
  try {
    const text = await getText("https://www.ipopremium.in/api/ipo/list", "application/json");
    const json = JSON.parse(text) as { status?: boolean; data?: RawIpo[] };
    if (json.status === false) throw new Error("upstream reported failure");
    const rows = Array.isArray(json.data) ? json.data : [];
    const ipos = rows.filter((r) => r && typeof r.name === "string").map(normalize);
    return {
      ipos,
      report: {
        source: "ipopremium",
        ok: true,
        count: ipos.length,
        active: activeIpos(ipos).length,
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ipos: [],
      report: {
        source: "ipopremium",
        ok: false,
        count: 0,
        active: 0,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  }
}

export type WatchIpo = {
  id: number;
  slug?: string | null;
  name: string;
  type?: string | null;
  issueStatus?: string | null;
  issuePrice?: number | null;
  estPrice?: number | null;
  premiumPct?: number | null;
  priceBand?: string | null;
  lotSize?: string | null;
  issueSize?: string | null;
  openDate?: string | null;
  closeDate?: string | null;
  allotmentDate?: string | null;
  listingDate?: string | null;
  gmp?: number | null;
  gmpGL?: number | null;
  gmpDisplay?: string | null;
  logo?: string | null;
};

/** Collects the RSC flight payload that Next.js streams into the HTML. */
export function extractNextFlightPayload(html: string): string {
  let payload = "";
  for (const match of html.matchAll(/self\.__next_f\.push\((\[1,"(?:[^"\\]|\\.)*"\])\)/g)) {
    try {
      const parsed = JSON.parse(match[1]) as unknown[];
      if (typeof parsed[1] === "string") payload += parsed[1];
    } catch {
      // ignore chunks that are not plain string payloads
    }
  }
  return payload;
}

/** Reads the balanced JSON array following `"initialIpos":[` in an unescaped flight payload. */
export function extractJsonArray(payload: string, key: string): unknown[] | null {
  const idx = payload.indexOf(`"${key}":[`);
  if (idx === -1) return null;
  const start = idx + key.length + 3;
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = start; i < payload.length; i++) {
    const ch = payload[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "[") depth++;
    else if (ch === "]") {
      depth--;
      if (depth === 0) {
        try {
          const value = JSON.parse(payload.slice(start, i + 1));
          return Array.isArray(value) ? value : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

export function normalizeWatchIpo(raw: WatchIpo): Ipo {
  const externalId = String(raw.id);
  const band = parsePriceBand(raw.priceBand || String(raw.issuePrice ?? ""));
  const min = band.min;
  const max = band.max;
  const lotText = raw.lotSize?.match(/\d[\d,]*/)?.[0];
  const lot = lotText ? Number(lotText.replace(/,/g, "")) || null : null;
  const hasGmp = raw.gmpGL != null && raw.gmpDisplay !== "—" && typeof raw.gmp === "number";
  const { gmp, gmpPercent } = normalizeGmp(hasGmp ? raw.gmp! : null, max, raw.premiumPct);
  const crores = Number.parseFloat(raw.issueSize || "");
  const logo = typeof raw.logo === "string" && raw.logo.trim() ? raw.logo.trim() : null;
  const slug = raw.slug || externalId;

  return {
    id: sourceId("ipowatch", externalId),
    name: raw.name.replace(/\s+/g, " ").trim(),
    board: /sme|emerge/i.test(raw.type || "") ? "SME" : "MAINBOARD",
    status: statusFrom(raw.issueStatus),
    priceBand: priceBandText(min, max),
    lot,
    minInvestment: lot && max ? inr(lot * max) : "-",
    gmp,
    gmpPercent,
    issueSize: Number.isFinite(crores) && crores > 0 ? `₹${crores.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr` : "-",
    open: fmtDate(raw.openDate),
    close: fmtDate(raw.closeDate),
    allotment: fmtDate(raw.allotmentDate),
    listing: fmtDate(raw.listingDate),
    logo: logo ? `/api/logo/${logoToken("ipowatch", externalId)}` : "",
    slug,
    sourceUrl: `https://ipowatch.in/${encodeURIComponent(slug)}/`,
    source: "ipowatch",
    externalId,
    sources: ["ipowatch"],
    logoSource: logo,
  };
}

export async function fetchIpoWatch(): Promise<SourceOutcome> {
  const started = Date.now();
  try {
    const html = await getText("https://ipowatch.in/", "text/html");
    const rows = extractJsonArray(extractNextFlightPayload(html), "initialIpos") as WatchIpo[] | null;
    if (!rows || rows.length === 0) throw new Error("no IPO payload found");
    const ipos = rows.filter((r) => r && typeof r.name === "string" && r.id != null).map(normalizeWatchIpo);
    return {
      ipos,
      report: {
        source: "ipowatch",
        ok: true,
        count: ipos.length,
        active: activeIpos(ipos).length,
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ipos: [],
      report: {
        source: "ipowatch",
        ok: false,
        count: 0,
        active: 0,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  }
}

export type NseIpo = {
  companyName?: string | null;
  issueEndDate?: string | null;
  issueStartDate?: string | null;
  issuePrice?: string | null;
  issueSize?: string | null;
  segment?: string | null;
  status?: string | null;
  symbol?: string | null;
};

export function normalizeNseIpo(raw: NseIpo): Ipo {
  const name = (raw.companyName || "").trim();
  const externalId = (raw.symbol || name).trim();
  const band = parsePriceBand(raw.issuePrice);
  const max = band.max;
  return {
    id: sourceId("nse", externalId),
    name,
    board: /sme/i.test(raw.segment || "") ? "SME" : "MAINBOARD",
    status: statusFrom(raw.status),
    priceBand: priceBandText(band.min, max),
    lot: null,
    minInvestment: "-",
    gmp: null,
    gmpPercent: null,
    // NSE exposes share count, not ₹ crore; leave issueSize unknown rather than mislabel it.
    issueSize: "-",
    open: fmtDate(raw.issueStartDate),
    close: fmtDate(raw.issueEndDate),
    allotment: "-",
    listing: "-",
    logo: "",
    slug: externalId.toLowerCase().replace(/[^a-z0-9]+/g, "-"),
    sourceUrl: "https://www.nseindia.com/",
    source: "nse",
    externalId,
    sources: ["nse"],
    logoSource: null,
  };
}

export async function fetchNse(): Promise<SourceOutcome> {
  const started = Date.now();
  try {
    const text = await getText(
      "https://www.nseindia.com/api/ipo-current-issue",
      "application/json, text/plain, */*",
      "https://www.nseindia.com/",
    );
    const rows = JSON.parse(text) as NseIpo[];
    if (!Array.isArray(rows)) throw new Error("unexpected NSE response");
    const ipos = rows.filter((r) => r && typeof r.companyName === "string").map(normalizeNseIpo);
    return {
      ipos,
      report: {
        source: "nse",
        ok: true,
        count: ipos.length,
        active: activeIpos(ipos).length,
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  } catch (err) {
    return {
      ipos: [],
      report: {
        source: "nse",
        ok: false,
        count: 0,
        active: 0,
        error: err instanceof Error ? err.message : String(err),
        durationMs: Date.now() - started,
        checkedAt: new Date().toISOString(),
      },
    };
  }
}

/** All adapters in priority order; exceptions are contained inside each outcome. */
export async function fetchAllSources(): Promise<SourceOutcome[]> {
  return Promise.all([fetchIpoPremium(), fetchIpoWatch(), fetchNse()]);
}

export function resolveLogoIp(tokens: string[], cache: Ipo[]): Ipo | undefined {
  for (const token of tokens) {
    const parsed = parseLogoToken(token);
    if (!parsed) continue;
    const match = cache.find((i) => i.source === parsed.source && i.externalId === parsed.externalId);
    if (match) return match;
    // Legacy bare numeric tokens belong to ipopremium.
    if (!token.includes(":") && parsed.source === "ipopremium") {
      const byId = cache.find((i) => i.id === Number(parsed.externalId));
      if (byId) return byId;
    }
  }
  return undefined;
}
