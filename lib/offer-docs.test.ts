import { test } from "node:test";
import assert from "node:assert/strict";
import { companyMatches, mapBseOfferDoc, mapNseOfferDoc, matchOfferDocs, normCompany } from "./offer-docs.ts";

test("normalizes company names for exchange matching", () => {
  assert.equal(normCompany("Sagar Defence Engineering Limited"), "sagardefenceengineering");
  assert.equal(normCompany("Krishna Buildspace Ltd."), "krishnabuildspace");
  assert.equal(companyMatches("Krishna Buildspace Ltd", "Krishna Buildspace Limited"), true);
  assert.equal(companyMatches("Ecofuel Systems Ltd", "Supreet Chemicals Limited"), false);
});

test("maps official NSE and BSE document feeds to allowlisted PDF URLs", () => {
  const nse = mapNseOfferDoc({
    company: "Krishna Buildspace Limited",
    drhpAttach: "https://nsearchives.nseindia.in/corporate/KrishnaDRHP.zip",
    rhpAttach: "https://nsearchives.nseindia.in/corporate/KrishnaRHP.pdf",
    fpAttach: "https://evil.example/unsafe.pdf",
  });
  assert.equal(nse.length, 2);
  assert.equal(nse[0].exchange, "NSE");

  const bse = mapBseOfferDoc({
    Scrip_Name: "Krishna Buildspace Limited",
    DRHP_Doc: "376997/IPO Prior/KrishnaBuildspaceLimitedDRHP.pdf",
    Red_Herring_Prospectus: "376997/IPO Open/RedHerringProspectus_20261221194800.pdf",
  });
  assert.equal(bse.length, 2);
  assert.equal(bse[0].url, "https://www.bseindia.com/corporates/download/376997/IPO%20Prior/KrishnaBuildspaceLimitedDRHP.pdf");
});

test("matches exchange documents to an IPO by company name", () => {
  const docs = matchOfferDocs(
    "Krishna Buildspace Ltd",
    [{ company: "Krishna Buildspace Limited", rhpAttach: "https://nsearchives.nseindia.in/corporate/krishna-rhp.pdf" }],
    [{ Scrip_Name: "Krishna Buildspace Limited", DRHP_Doc: "376997/IPO Prior/krishna-drhp.pdf" }],
  );
  assert.equal(docs.length, 2);
  assert.deepEqual(docs.map((d) => d.exchange), ["NSE", "BSE"]);
});
