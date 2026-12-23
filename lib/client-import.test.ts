import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClientsCsv, SAMPLE_CSV } from "./client-import.ts";
import { parseCsv } from "./csv.ts";

test("parses quoted CSV cells and CRLF", () => {
  const rows = parseCsv('client_code,name\r\n"C1","Shah, Rahul"\r\n');
  assert.deepEqual(rows, [
    ["client_code", "name"],
    ["C1", "Shah, Rahul"],
  ]);
});

test("sample CSV imports cleanly", () => {
  const result = parseClientsCsv(SAMPLE_CSV);
  assert.equal(result.errors.length, 0);
  assert.equal(result.rows.length, 2);
  assert.equal(result.rows[0].pan, "ABCDE1234F");
  assert.equal(result.rows[0].upiId, "rahul@hdfcbank");
});

test("rejects invalid PAN, bad UPI and duplicate rows", () => {
  const csv = [
    "Client Code,Client Name,PAN,UPI ID",
    "C1,Rahul,ABCDE1234F,rahul@hdfcbank",
    "C2,Invalid Pan,12345,priya@icici",
    "C3,Bad UPI,FGHIJ5678K,not-an-upi",
    "C1,Duplicate Code,FGHIJ5678K,dup@icici",
  ].join("\n");
  const result = parseClientsCsv(csv);
  assert.equal(result.rows.length, 1);
  assert.equal(result.errors.length, 3);
});
