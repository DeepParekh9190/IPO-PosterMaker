import { normalizeHeader, PAN_RE, parseCsv, UPI_RE } from "./csv.ts";

export type ClientRow = {
  clientCode: string;
  name: string;
  pan: string;
  dpId: string | null;
  bankName: string | null;
  upiId: string | null;
  phone: string | null;
  email: string | null;
};

export type ImportResult = {
  rows: ClientRow[];
  errors: string[];
};

const ALIASES: Record<string, keyof ClientRow> = {
  clientcode: "clientCode",
  clientid: "clientCode",
  code: "clientCode",
  name: "name",
  clientname: "name",
  fullname: "name",
  pan: "pan",
  pannumber: "pan",
  dpid: "dpId",
  dp: "dpId",
  bankname: "bankName",
  bank: "bankName",
  upi: "upiId",
  upiid: "upiId",
  phone: "phone",
  mobile: "phone",
  email: "email",
  emailid: "email",
};

const optional = (v: string | undefined) => (v && v.trim() ? v.trim() : null);

export function parseClientsCsv(text: string): ImportResult {
  const matrix = parseCsv(text);
  if (matrix.length < 2) return { rows: [], errors: ["CSV must contain a header row and at least one client row."] };

  const header = matrix[0].map((h) => ALIASES[normalizeHeader(h)]);
  if (!header.includes("clientCode") || !header.includes("name") || !header.includes("pan")) {
    return { rows: [], errors: ["Header must include client_code, name and pan columns."] };
  }

  const rows: ClientRow[] = [];
  const errors: string[] = [];
  const seenCodes = new Set<string>();
  const seenPans = new Set<string>();

  matrix.slice(1).forEach((cells, index) => {
    const line = index + 2;
    const get = (key: keyof ClientRow) => {
      const pos = header.indexOf(key);
      return pos === -1 ? "" : (cells[pos] ?? "").trim();
    };
    const clientCode = get("clientCode");
    const name = get("name");
    const pan = get("pan").toUpperCase();
    const upiId = optional(get("upiId"));

    if (!clientCode || !name || !pan) {
      errors.push(`Row ${line}: client_code, name and pan are required.`);
      return;
    }
    if (!PAN_RE.test(pan)) {
      errors.push(`Row ${line}: invalid PAN "${pan}".`);
      return;
    }
    if (upiId && !UPI_RE.test(upiId)) {
      errors.push(`Row ${line}: invalid UPI ID "${upiId}".`);
      return;
    }
    const codeKey = clientCode.toLowerCase();
    if (seenCodes.has(codeKey) || seenPans.has(pan)) {
      errors.push(`Row ${line}: duplicate client_code or PAN in file.`);
      return;
    }
    seenCodes.add(codeKey);
    seenPans.add(pan);
    rows.push({
      clientCode,
      name,
      pan,
      dpId: optional(get("dpId")),
      bankName: optional(get("bankName")),
      upiId,
      phone: optional(get("phone")),
      email: optional(get("email")),
    });
  });

  return { rows, errors };
}

export const SAMPLE_CSV = [
  "client_code,name,pan,dp_id,bank_name,upi_id,phone,email",
  "C1001,Rahul Shah,ABCDE1234F,DP1234,HDFC,rahul@hdfcbank,9876543210,rahul@example.com",
  "C1002,Priya Patel,FGHIJ5678K,DP5678,ICICI,priya@icici,9876543211,priya@example.com",
].join("\n");
