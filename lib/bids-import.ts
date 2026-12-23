import { normalizeHeader, parseCsv } from "./csv.ts";

export type BidCsvRow = {
  clientCode: string;
  ipoRef: string;
  category: string;
  quantity: number;
  pricePerShare: number | null;
  cutOff: boolean;
};

const ALIASES: Record<string, keyof BidCsvRow> = {
  clientcode: "clientCode",
  clientid: "clientCode",
  code: "clientCode",
  ipo: "ipoRef",
  ipoid: "ipoRef",
  iposlug: "ipoRef",
  iponame: "ipoRef",
  companyname: "ipoRef",
  category: "category",
  quantity: "quantity",
  qty: "quantity",
  shares: "quantity",
  price: "pricePerShare",
  pricepershare: "pricePerShare",
  bidprice: "pricePerShare",
  cutoff: "cutOff",
  iscutoff: "cutOff",
};

export function parseBidsCsv(text: string): { rows: BidCsvRow[]; errors: string[] } {
  const matrix = parseCsv(text);
  if (matrix.length < 2) return { rows: [], errors: ["CSV must contain a header and at least one bid row."] };
  const header = matrix[0].map((h) => ALIASES[normalizeHeader(h)]);
  for (const required of ["clientCode", "ipoRef", "quantity"] as const) {
    if (!header.includes(required)) {
      return { rows: [], errors: [`Header must include a ${required} column.`] };
    }
  }
  const rows: BidCsvRow[] = [];
  const errors: string[] = [];
  matrix.slice(1).forEach((cells, idx) => {
    const line = idx + 2;
    const get = (key: keyof BidCsvRow) => {
      const pos = header.indexOf(key);
      return pos === -1 ? "" : (cells[pos] ?? "").trim();
    };
    const clientCode = get("clientCode");
    const ipoRef = get("ipoRef");
    const quantity = Number(get("quantity").replace(/,/g, ""));
    const priceRaw = get("pricePerShare").replace(/[^0-9.]/g, "");
    const pricePerShare = priceRaw ? Number(priceRaw) : null;
    const cutOffRaw = get("cutOff").toLowerCase();
    const cutOff = ["1", "yes", "true", "y"].includes(cutOffRaw);
    if (!clientCode || !ipoRef || !Number.isInteger(quantity) || quantity <= 0) {
      errors.push(`Row ${line}: client_code, ipo and a positive integer quantity are required.`);
      return;
    }
    if (!cutOff && (pricePerShare == null || pricePerShare <= 0)) {
      errors.push(`Row ${line}: price_per_share is required unless cut_off is yes.`);
      return;
    }
    rows.push({ clientCode, ipoRef, category: get("category") || "Individual", quantity, pricePerShare, cutOff });
  });
  return { rows, errors };
}

export const SAMPLE_BIDS_CSV = [
  "client_code,ipo_id,category,quantity,price_per_share,cut_off",
  "C2001,1362,Individual,210,142,no",
  "C2002,1362,Individual,105,,yes",
].join("\n");

/** Builds a UPI collect-intent deep link to be opened and approved by the client in their own UPI app. */
export function buildUpiIntent(params: {
  upiId: string;
  payeeName: string;
  amount: number;
  note: string;
}): string {
  const url = new URL("upi://pay");
  url.searchParams.set("pa", params.upiId);
  url.searchParams.set("pn", params.payeeName.slice(0, 99));
  url.searchParams.set("am", String(params.amount));
  url.searchParams.set("cu", "INR");
  url.searchParams.set("tn", params.note.slice(0, 99));
  return url.toString();
}
