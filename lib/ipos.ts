export type SourceKey = "ipopremium" | "ipowatch" | "nse";

export type RawIpo = {
  id: number;
  name: string;
  is_new_sme: number | null;
  lot_size: number | null;
  min_price: number | null;
  max_price: number | null;
  open: string | null;
  close: string | null;
  allotment_date: string | null;
  listing_date: string | null;
  icon_url: string | null;
  premium: number | null;
  issue_size: string | null;
  current_status: string | null;
  slug: string | null;
};

export type Ipo = {
  id: number;
  name: string;
  board: "MAINBOARD" | "SME";
  status: string;
  priceBand: string;
  lot: number | null;
  minInvestment: string;
  gmp: number | null;
  gmpPercent: string | null;
  issueSize: string;
  open: string;
  close: string;
  allotment: string;
  listing: string;
  logo: string;
  slug: string;
  sourceUrl: string;
  /** Origin platform and its id, used by the logo proxy and the admin panel. */
  source?: SourceKey;
  externalId?: string;
  sources?: SourceKey[];
  /** Upstream logo URL, only ever proxied through allowlisted hosts. */
  logoSource?: string | null;
};

export const SOURCE_ORDER: SourceKey[] = ["ipopremium", "ipowatch", "nse"];

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH_INDEX: Record<string, number> = Object.fromEntries(MONTHS.map((m, i) => [m.toLowerCase(), i + 1]));

export const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export function fmtDate(value: string | null | undefined): string {
  if (!value) return "-";
  const iso = toIsoDate(value);
  if (!iso) return "-";
  const [y, m, d] = iso.split("-").map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Converts "22 Dec 2026", "2026-12-28T00:00:00", "22-Dec-2026" to YYYY-MM-DD. */
export function toIsoDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(trimmed);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const dmy = /^(\d{1,2})[\s-]+([A-Za-z]{3,9})[\s-]+(\d{4})$/.exec(trimmed);
  if (dmy) {
    const month = MONTH_INDEX[dmy[2].slice(0, 3).toLowerCase()];
    if (!month) return null;
    return `${dmy[3]}-${String(month).padStart(2, "0")}-${dmy[1].padStart(2, "0")}`;
  }
  const ymd = /^(\d{4})[\s-]+([A-Za-z]{3,9})[\s-]+(\d{1,2})$/.exec(trimmed);
  if (ymd) {
    const month = MONTH_INDEX[ymd[2].slice(0, 3).toLowerCase()];
    if (!month) return null;
    return `${ymd[1]}-${String(month).padStart(2, "0")}-${ymd[3].padStart(2, "0")}`;
  }
  return null;
}

/** Extracts min/max price from "Rs.102 to Rs.108", "₹660.00 - ₹693.00", or bare numbers. */
export function parsePriceBand(value: string | null | undefined): { min: number | null; max: number | null } {
  if (!value) return { min: null, max: null };
  const nums = value
    .replace(/[<>]?rs\.?/gi, " ")
    .match(/\d+(?:\.\d+)?/g)
    ?.map(Number)
    .filter((n) => Number.isFinite(n) && n > 0);
  if (!nums || nums.length === 0) return { min: null, max: null };
  const min = Math.min(...nums.slice(0, 2));
  const max = Math.max(...nums.slice(0, 2));
  return { min, max };
}

export function priceBandText(min: number | null, max: number | null): string {
  if (min && max) return min === max ? inr(min) : `${inr(min)} – ${inr(max)}`;
  if (max) return inr(max);
  return "TBA";
}

export function normalize(raw: RawIpo): Ipo {
  const price = (n: number | null) => (n != null && n > 0 ? n : null);
  const min = price(raw.min_price);
  const max = price(raw.max_price);
  // shortcut: issue_size is assumed to be ₹ crore (site prints bare numbers); verify before public use.
  const crores = Number(raw.issue_size);
  const gmp = typeof raw.premium === "number" ? raw.premium : null;
  const status = (raw.current_status || "unknown").toLowerCase();
  const id = raw.id;

  return {
    id,
    name: raw.name.replace(/\s*\((?:BSE |NSE )?(?:MAINBOARD|SME)\)\s*$/i, "").trim(),
    board: raw.is_new_sme || /\([^)]*SME\)\s*$/i.test(raw.name) ? "SME" : "MAINBOARD",
    // upstream says "open"; the UI filter/card keys use "live"
    status: status === "open" ? "live" : status,
    priceBand: priceBandText(min, max),
    lot: raw.lot_size && raw.lot_size > 0 ? raw.lot_size : null,
    minInvestment: raw.lot_size && max ? inr(raw.lot_size * max) : "-",
    gmp,
    gmpPercent: gmp != null && max ? `${((gmp / max) * 100).toFixed(1)}%` : null,
    issueSize:
      Number.isFinite(crores) && crores > 0
        ? `₹${crores.toLocaleString("en-IN", { maximumFractionDigits: 0 })} Cr`
        : "-",
    open: fmtDate(raw.open),
    close: fmtDate(raw.close),
    allotment: fmtDate(raw.allotment_date),
    listing: fmtDate(raw.listing_date),
    logo: `/api/logo/${id}`,
    slug: raw.slug || String(id),
    sourceUrl: "https://www.ipopremium.in",
    source: "ipopremium",
    externalId: String(id),
    sources: ["ipopremium"],
    logoSource: raw.icon_url || logoUrl(id),
  };
}

/** Stable positive integer id derived from a non-ipopremium source token. */
export function sourceId(source: SourceKey, externalId: string): number {
  let hash = 2166136261;
  const input = `${source}:${externalId}`;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return 1_000_000_000 + (hash >>> 0) % 900_000_000;
}

export function logoToken(source: SourceKey, externalId: string): string {
  return `${source}:${encodeURIComponent(externalId)}`;
}

export function parseLogoToken(token: string): { source: SourceKey; externalId: string } | null {
  const colon = token.indexOf(":");
  if (colon === -1) {
    return /^\d+$/.test(token) ? { source: "ipopremium", externalId: token } : null;
  }
  const source = token.slice(0, colon) as SourceKey;
  if (!SOURCE_ORDER.includes(source)) return null;
  try {
    return { source, externalId: decodeURIComponent(token.slice(colon + 1)) };
  } catch {
    return null;
  }
}

export function logoUrl(id: number): string {
  return `https://assets.ipopremium.in/images/ipo/${id}.png`;
}

export function initials(name: string): string {
  const words = name.replace(/\b(limited|ltd|private|pvt)\b/gi, "").trim().split(/\s+/);
  return words.slice(0, 2).map((w) => w[0]).join("").toUpperCase() || "IPO";
}
