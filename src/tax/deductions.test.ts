import assert from "node:assert/strict";
import { test } from "node:test";
import { DeductionInputError, deductionLines, estimate, parseDeductions, rentRelief } from "./deductions.js";

test("rent relief is 20% of rent, capped at ₦500,000", () => {
  assert.equal(rentRelief(1_500_000), 300_000);
  assert.equal(rentRelief(2_500_000), 500_000);
  assert.equal(rentRelief(6_000_000), 500_000);
  assert.equal(rentRelief(0), 0);
});

test("deductions come off income before the bands apply", () => {
  const e = estimate(5_000_000, { rentPaidNgn: 1_500_000, pensionNgn: 400_000 });
  assert.equal(e.deductionsNgn, 700_000);
  assert.equal(e.chargeableNgn, 4_300_000);
  assert.equal(e.annualTaxNgn, 564_000); // 15% × 2.2m + 18% × 1.3m
  assert.equal(e.rateOnGross.toFixed(4), "0.1128");
  assert.equal(e.bands[0].taxedNgn, 800_000);
  assert.equal(e.bands[1].taxNgn, 330_000);
});

test("no deductions matches the plain 2026 bands", () => {
  const e = estimate(5_000_000);
  assert.equal(e.annualTaxNgn, 690_000);
  assert.equal(e.lines.length, 0);
});

test("deductions can bring income into the tax-free band, never below zero", () => {
  const e = estimate(1_200_000, { workExpensesNgn: 300_000, nhfNgn: 200_000 });
  assert.equal(e.chargeableNgn, 700_000);
  assert.equal(e.annualTaxNgn, 0);
  assert.equal(estimate(500_000, { workExpensesNgn: 900_000 }).chargeableNgn, 0);
});

test("all seven deduction types are counted", () => {
  const lines = deductionLines({ rentPaidNgn: 1, pensionNgn: 1, nhisNgn: 1, nhfNgn: 1, lifeInsuranceNgn: 1, homeLoanInterestNgn: 1, workExpensesNgn: 1 });
  assert.equal(lines.length, 7);
});

test("parsing: commas and ₦ are fine, blanks are skipped, nonsense is refused", () => {
  assert.deepEqual(parseDeductions({ rentPaidNgn: "₦1,200,000", pensionNgn: "", nhisNgn: "0" }), { rentPaidNgn: 1_200_000 });
  assert.equal(parseDeductions({}), undefined);
  assert.throws(() => parseDeductions({ pensionNgn: "-1" }), DeductionInputError);
  assert.throws(() => parseDeductions({ pensionNgn: "1.5" }), DeductionInputError);
  assert.throws(() => parseDeductions({ pensionNgn: "99999999999" }), DeductionInputError);
});
