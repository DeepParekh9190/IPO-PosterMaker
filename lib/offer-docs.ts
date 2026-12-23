import { eq } from "drizzle-orm";
import { getDb } from "./db.ts";
import { ipos, type OfferDocument } from "./schema.ts";

const HEADERS = {
  "user-agent":
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36",
  accept: "application/json, text/plain, */*",
  "accept-language": "en-US,en;q=0.9",
};

export type NseOfferDocRow = {
  company?: string | null;
  drhpAttach?: string | null;
  rhpAttach?: string | null;
  fpAttach?: string | null;
  advAttach?: string | null;
};

export type BseOfferDocRow = {
  Scrip_Name?: string | null;
  DRHP_Doc?: string | null;
  Red_Herring_Prospectus?: string | null;
  Prospectus?: string | null;
  T5Stage_Document?: string | null;
};

const pdfUrl = (value: string | null | undefined): string | null => {
  if (!value) return null;
  const v = value.trim();
  if (!v || /^[-0]+$/.test(v)) return null;
  const url = v.startsWith("http") ? v : `https://www.bseindia.com/corporates/download/${v.split("/").map(encodeURIComponent).join("/")}`;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return null;
    if (!["nsearchives.nseindia.in", "nsearchives.nseindia.com", "www.bseindia.com", "api.bseindia.com"].includes(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
};

export function normCompany(name: string): string {
  return name
    .toLowerCase()
    .replace(/\b(limited|ltd\.?|private|pvt\.?|company|co\.?|india)\b/g, " ")
    .replace(/[^a-z0-9]+/g, "")
    .trim();
}

export function companyMatches(a: string, b: string): boolean {
  const na = normCompany(a);
  const nb = normCompany(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  return (
    (na.length >= 8 && nb.length >= 8 && (na.includes(nb) || nb.includes(na))) ||
    (na.length >= 6 && nb.length >= 6 && na.slice(0, 8) === nb.slice(0, 8))
  );
}

export function mapNseOfferDoc(row: NseOfferDocRow): OfferDocument[] {
  const docs: OfferDocument[] = [];
  const add = (url: string | null, type: OfferDocument["type"], label: string) => {
    if (url) docs.push({ exchange: "NSE", type, label, url });
  };
  add(pdfUrl(row.drhpAttach), "DRHP", "NSE · Draft Red Herring Prospectus (DRHP)");
  add(pdfUrl(row.rhpAttach), "RHP", "NSE · Red Herring Prospectus (RHP)");
  add(pdfUrl(row.fpAttach), "Prospectus", "NSE · Final Prospectus");
  add(pdfUrl(row.advAttach), "Advertisement", "NSE · Abridged Prospectus / Advertisement");
  return docs;
}

export function mapBseOfferDoc(row: BseOfferDocRow): OfferDocument[] {
  const docs: OfferDocument[] = [];
  const add = (value: string | null | undefined, type: OfferDocument["type"], label: string) => {
    const url = pdfUrl(value);
    if (url) docs.push({ exchange: "BSE", type, label, url });
  };
  add(row.DRHP_Doc, "DRHP", "BSE · Draft Red Herring Prospectus (DRHP)");
  add(row.Red_Herring_Prospectus, "RHP", "BSE · Red Herring Prospectus (RHP)");
  add(row.Prospectus, "Prospectus", "BSE · Final Prospectus");
  add(row.T5Stage_Document, "Allotment", "BSE · Basis of Allotment");
  return docs;
}

export function matchOfferDocs(
  ipoName: string,
  nseRows: NseOfferDocRow[],
  bseRows: BseOfferDocRow[],
): OfferDocument[] {
  const found: OfferDocument[] = [];
  const urls = new Set<string>();
  for (const row of nseRows) {
    if (row.company && companyMatches(ipoName, row.company)) {
      for (const doc of mapNseOfferDoc(row)) {
        if (!urls.has(doc.url)) {
          urls.add(doc.url);
          found.push(doc);
        }
      }
    }
  }
  for (const row of bseRows) {
    if (row.Scrip_Name && companyMatches(ipoName, row.Scrip_Name)) {
      for (const doc of mapBseOfferDoc(row)) {
        if (!urls.has(doc.url)) {
          urls.add(doc.url);
          found.push(doc);
        }
      }
    }
  }
  const rank: Record<string, number> = { RHP: 0, Advertisement: 1, Prospectus: 2, DRHP: 3, Allotment: 4 };
  return found.sort((a, b) => (rank[a.type] ?? 9) - (rank[b.type] ?? 9));
}

async function fetchJson<T>(url: string, referer: string, tableKey?: string): Promise<T[]> {
  const res = await fetch(url, {
    headers: { ...HEADERS, referer },
    cache: "no-store",
    signal: AbortSignal.timeout(25000),
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const json = (await res.json()) as unknown;
  if (Array.isArray(json)) return json as T[];
  if (tableKey && json && typeof json === "object" && Array.isArray((json as Record<string, unknown>)[tableKey])) {
    return (json as Record<string, unknown>)[tableKey] as T[];
  }
  return [];
}

export async function fetchOfficialOfferDocs(): Promise<{
  nse: NseOfferDocRow[];
  bse: BseOfferDocRow[];
}> {
  const fmt = (d: Date) =>
    `${String(d.getDate()).padStart(2, "0")}-${String(d.getMonth() + 1).padStart(2, "0")}-${d.getFullYear()}`;
  const to = new Date();
  const from = new Date(to.getTime() - 365 * 86_400_000);
  const range = `from_date=${fmt(from)}&to_date=${fmt(to)}`;

  const [nseEq, nseSme, bse] = await Promise.allSettled([
    fetchJson<NseOfferDocRow>(
      `https://www.nseindia.in/api/corporates/offerdocs?index=equities&${range}`,
      "https://www.nseindia.com/companies-listing/corporate-filings-offer-documents",
    ),
    fetchJson<NseOfferDocRow>(
      `https://www.nseindia.in/api/corporates/offerdocs?index=sme&${range}`,
      "https://www.nseindia.com/companies-listing/corporate-filings-offer-documents",
    ),
    fetchJson<BseOfferDocRow>(
      "https://api.bseindia.com/BseIndiaAPI/api/Pubissues_IPODRHP_par_ng/w?flag=IPO",
      "https://www.bseindia.com/markets/PublicIssues/IPODRHP",
      "table",
    ),
  ]);

  return {
    nse: [
      ...(nseEq.status === "fulfilled" ? nseEq.value : []),
      ...(nseSme.status === "fulfilled" ? nseSme.value : []),
    ],
    bse: bse.status === "fulfilled" ? bse.value : [],
  };
}

/** Matches official NSE/BSE offer document PDFs to the Neon IPO catalogue. */
export async function syncOfferDocsToDb(): Promise<{ matched: number; documents: number; nseRows: number; bseRows: number }> {
  const db = getDb();
  if (!db) return { matched: 0, documents: 0, nseRows: 0, bseRows: 0 };
  const { nse, bse } = await fetchOfficialOfferDocs();
  if (nse.length === 0 && bse.length === 0) return { matched: 0, documents: 0, nseRows: 0, bseRows: 0 };

  const ipoRows = await db.select({ id: ipos.id, name: ipos.name }).from(ipos).where(eq(ipos.published, true));
  let matched = 0;
  let documents = 0;
  for (const ipo of ipoRows) {
    const docs = matchOfferDocs(ipo.name, nse, bse);
    if (docs.length === 0) continue;
    await db.update(ipos).set({ offerDocuments: docs }).where(eq(ipos.id, ipo.id));
    matched += 1;
    documents += docs.length;
  }
  return { matched, documents, nseRows: nse.length, bseRows: bse.length };
}
