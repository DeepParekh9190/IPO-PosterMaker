import { test } from "node:test";
import assert from "node:assert/strict";
import { buildUpiIntent, parseBidsCsv, SAMPLE_BIDS_CSV } from "./bids-import.ts";

test("sample bids CSV parses with cut-off and fixed price rows", () => {
  const result = parseBidsCsv(SAMPLE_BIDS_CSV);
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].quantity, 210);
  assert.equal(result.rows[0].pricePerShare, 142);
  assert.equal(result.rows[0].cutOff, false);
  assert.equal(result.rows[1].cutOff, true);
  assert.equal(result.rows[1].pricePerShare, null);
});

test("rejects invalid bid quantities and missing prices", () => {
  const result = parseBidsCsv(
    [
      "client_code,ipo_id,quantity,price_per_share,cut_off",
      "C1,1362,0,142,no",
      "C2,1362,105,,no",
      "C3,1362,210,142,no",
    ].join("\n"),
  );
  assert.equal(result.rows.length, 1);
  assert.equal(result.errors.length, 2);
});

test("UPI intent link includes client VPA, amount and memo", () => {
  const url = new URL(
    buildUpiIntent({ upiId: "rahul@hdfcbank", payeeName: "Demo Broking", amount: 29820, note: "IPO bid C1" }),
  );
  assert.equal(url.protocol, "upi:");
  assert.equal(url.searchParams.get("pa"), "rahul@hdfcbank");
  assert.equal(url.searchParams.get("am"), "29820");
  assert.equal(url.searchParams.get("cu"), "INR");
});
