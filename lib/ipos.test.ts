import { test } from "node:test";
import assert from "node:assert/strict";
import {
  fmtDate,
  logoToken,
  normalize,
  parseLogoToken,
  parsePriceBand,
  sourceId,
  toIsoDate,
  type RawIpo,
} from "./ipos.ts";
import {
  activeIpos,
  extractJsonArray,
  extractNextFlightPayload,
  formattedDateToIso,
  ipoKey,
  mergeIpos,
  normalizeNseIpo,
  normalizeWatchIpo,
  resolveLogoIp,
  type WatchIpo,
} from "./sources.ts";
import { templates } from "./copy.ts";

const raw: RawIpo = {
  id: 829,
  name: "Paras Healthcare Limited (MAINBOARD)",
  is_new_sme: 0,
  lot_size: 21,
  min_price: 660,
  max_price: 693,
  open: "2026-10-21",
  close: "2026-10-23",
  allotment_date: "2026-10-26",
  listing_date: "2026-10-28",
  icon_url: "https://assets.ipopremium.in/images/ipo/829.png",
  premium: 50,
  issue_size: "1450.00",
  current_status: "upcoming",
  slug: "paras-healthcare-limited",
};

test("normalizes a real row", () => {
  const ipo = normalize(raw);
  assert.equal(ipo.name, "Paras Healthcare Limited");
  assert.equal(ipo.board, "MAINBOARD");
  assert.equal(ipo.priceBand, "₹660 – ₹693");
  assert.equal(ipo.minInvestment, "₹14,553");
  assert.equal(ipo.gmpPercent, "7.2%");
  assert.equal(ipo.issueSize, "₹1,450 Cr");
  assert.equal(ipo.open, "21 Oct 2026");
  assert.equal(ipo.logo, "/api/logo/829");
});

test("missing numbers never become NaN", () => {
  const ipo = normalize({ ...raw, premium: null, lot_size: null, max_price: null, min_price: null, issue_size: null });
  assert.equal(ipo.gmp, null);
  assert.equal(ipo.gmpPercent, null);
  assert.equal(ipo.minInvestment, "-");
  assert.equal(ipo.priceBand, "TBA");
  assert.equal(ipo.issueSize, "-");
});

test("zero prices are treated as not announced", () => {
  const ipo = normalize({ ...raw, min_price: 0, max_price: 0, lot_size: 0, premium: 0 });
  assert.equal(ipo.priceBand, "TBA");
  assert.equal(ipo.minInvestment, "-");
  assert.equal(ipo.lot, null);
  assert.equal(ipo.gmpPercent, null);
});

test("upstream 'open' maps to live", () => {
  assert.equal(normalize({ ...raw, current_status: "open" }).status, "live");
});

test("sme flag and blank dates", () => {
  const ipo = normalize({ ...raw, name: "Tiny Ltd (SME)", is_new_sme: 1, open: null });
  assert.equal(ipo.board, "SME");
  assert.equal(ipo.name, "Tiny Ltd");
  assert.equal(ipo.open, "-");
});

test("exchange-tagged SME suffix is stripped", () => {
  const ipo = normalize({ ...raw, name: "Core4 Engineers Ltd (BSE SME)", is_new_sme: 0 });
  assert.equal(ipo.name, "Core4 Engineers Ltd");
  assert.equal(ipo.board, "SME");
});

test("date and price parsing helpers handle multiple upstream formats", () => {
  assert.equal(toIsoDate("22 Dec 2026"), "2026-12-22");
  assert.equal(toIsoDate("22-Dec-2026"), "2026-12-22");
  assert.equal(toIsoDate("2026-12-28T00:00:00"), "2026-12-28");
  assert.equal(fmtDate("22-Dec-2026"), "22 Dec 2026");
  assert.equal(formattedDateToIso("22 Dec 2026"), "2026-12-22");
  assert.deepEqual(parsePriceBand("Rs.102 to Rs.108"), { min: 102, max: 108 });
  assert.deepEqual(parsePriceBand("₹84.00"), { min: 84, max: 84 });
});

test("ipowatch RSC payload extraction and normalization", () => {
  const row: WatchIpo = {
    id: 2619,
    slug: "sagar-defence-engineering-ipo-details",
    name: "Sagar Defence Engineering",
    type: "Mainboard",
    issueStatus: "Open",
    issuePrice: 98,
    priceBand: "₹93.00 - ₹98.00",
    lotSize: "152 shares",
    issueSize: "1420.95 Cr",
    openDate: "22 Dec 2026",
    closeDate: "24 Dec 2026",
    allotmentDate: "2026-12-28T00:00:00",
    listingDate: "2026-12-30T00:00:00",
    gmp: 27,
    gmpGL: 1,
    gmpDisplay: "₹27.00",
    logo: "https://ipowatch.in/documents//CompanyLogo/2619/sagar.jpg",
  };
  const flight = `self.__next_f.push([1,"{\\"initialIpos\\":[${JSON.stringify(row).replace(/"/g, '\\"')}],\\"initialNews\\":[]}"])`;
  const payload = extractNextFlightPayload(flight);
  const rows = extractJsonArray(payload, "initialIpos");
  assert.ok(rows && rows.length === 1);

  const ipo = normalizeWatchIpo(rows[0] as WatchIpo);
  assert.equal(ipo.status, "live");
  assert.equal(ipo.priceBand, "₹93 – ₹98");
  assert.equal(ipo.lot, 152);
  assert.equal(ipo.minInvestment, "₹14,896");
  assert.equal(ipo.gmp, 27);
  assert.equal(ipo.gmpPercent, "27.6%");
  assert.equal(ipo.issueSize, "₹1,421 Cr");
  assert.equal(ipo.open, "22 Dec 2026");
  assert.equal(ipo.logo, `/api/logo/${logoToken("ipowatch", "2619")}`);
  assert.equal(ipo.source, "ipowatch");
});

test("ipowatch null GMP marker is not shown as zero", () => {
  const ipo = normalizeWatchIpo({
    id: 2649,
    name: "Maharaja Polyfab",
    issueStatus: "Open",
    priceBand: "₹84.00",
    gmp: 0,
    gmpGL: null,
    gmpDisplay: "—",
  });
  assert.equal(ipo.gmp, null);
  assert.equal(ipo.gmpPercent, null);
});

test("NSE active issue normalizes without inventing GMP or issue size", () => {
  const ipo = normalizeNseIpo({
    companyName: "Eco Fuel Systems (India) Limited",
    issuePrice: "Rs.102 to Rs.108",
    issueStartDate: "21-Dec-2026",
    issueEndDate: "23-Dec-2026",
    segment: "SME",
    status: "Active",
    symbol: "ECOFUEL",
  });
  assert.equal(ipo.status, "live");
  assert.equal(ipo.board, "SME");
  assert.equal(ipo.priceBand, "₹102 – ₹108");
  assert.equal(ipo.gmp, null);
  assert.equal(ipo.issueSize, "-");
  assert.equal(ipo.open, "21 Dec 2026");
});

test("merging dedupes platforms and fills GMP gaps", () => {
  const primary = normalize({ ...raw, current_status: "open", premium: null });
  const secondary = normalizeWatchIpo({
    id: 2619,
    name: "Paras Healthcare Limited",
    type: "Mainboard",
    issueStatus: "Open",
    priceBand: "₹660.00 - ₹693.00",
    lotSize: "21 shares",
    issueSize: "1450.00 Cr",
    gmp: 50,
    gmpGL: 1,
    gmpDisplay: "₹50.00",
  });
  const nse = normalizeNseIpo({
    companyName: "Some Other Company Limited",
    issuePrice: "Rs.50 to Rs.55",
    issueStartDate: "23-Dec-2026",
    issueEndDate: "26-Dec-2026",
    status: "Active",
    symbol: "OTHER",
  });
  const merged = mergeIpos([[primary], [secondary], [nse]]);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, "Paras Healthcare Limited");
  assert.equal(merged[0].gmp, 50);
  assert.equal(merged[0].gmpPercent, "7.2%");
  assert.deepEqual(merged[0].sources, ["ipopremium", "ipowatch"]);
  assert.equal(ipoKey(primary), ipoKey(secondary));
  assert.equal(activeIpos(merged).length, 2);
});

test("logo tokens resolve back to the right platform record", () => {
  const watch = normalizeWatchIpo({ id: 2619, name: "Sagar Defence", logo: "https://ipowatch.in/x.jpg" });
  const token = watch.logo.replace("/api/logo/", "");
  assert.deepEqual(parseLogoToken(token), { source: "ipowatch", externalId: "2619" });
  assert.deepEqual(parseLogoToken("829"), { source: "ipopremium", externalId: "829" });
  assert.equal(parseLogoToken("https://evil.example/x.png"), null);
  assert.equal(resolveLogoIp([token], [watch])?.id, watch.id);
  assert.equal(sourceId("ipowatch", "2619") > 1_000_000_000, true);
});

test("copy templates omit GMP when admin hides it", () => {
  const ipo = normalize({ ...raw, premium: 50 });
  for (const template of templates) {
    assert.match(template.build(ipo, true), /GMP/);
    assert.doesNotMatch(template.build(ipo, false), /GMP/);
  }
});
