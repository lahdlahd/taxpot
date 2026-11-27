import { strict as assert } from "node:assert";
import { test } from "node:test";
import {
  CONVERT_THRESHOLD_USDT,
  annualTax,
  effectiveRate,
  marginalRate,
  splitPayment,
  taxShareOfPayment,
  yearSummary,
} from "./nigeria2026.js";

// Expected values worked by hand from the bands; two match published worked examples.
test("tax-free band", () => {
  assert.equal(annualTax(0), 0);
  assert.equal(annualTax(800_000), 0);
  assert.equal(effectiveRate(500_000), 0);
});

test("band edges", () => {
  assert.equal(annualTax(3_000_000), 330_000); // 15% of 2.2m
  assert.equal(annualTax(12_000_000), 330_000 + 1_620_000); // + 18% of 9m
  assert.equal(annualTax(25_000_000), 1_950_000 + 2_730_000); // + 21% of 13m
  assert.equal(annualTax(50_000_000), 4_680_000 + 5_750_000); // + 23% of 25m
  assert.equal(annualTax(60_000_000), 10_430_000 + 2_500_000); // + 25% of 10m
});

test("published worked examples", () => {
  // BusinessDay: ₦15m -> ₦2,580,000
  assert.equal(annualTax(15_000_000), 2_580_000);
  // Cleva: ₦3,830,000 -> ₦479,400
  assert.equal(annualTax(3_830_000), 479_400);
});

test("effective rate for ₦5m is 13.8%", () => {
  assert.equal(annualTax(5_000_000), 690_000);
  assert.ok(Math.abs(effectiveRate(5_000_000) - 0.138) < 1e-12);
});

test("marginal rate", () => {
  assert.equal(marginalRate(500_000), 0);
  assert.equal(marginalRate(800_000), 0.15);
  assert.equal(marginalRate(5_000_000), 0.18);
  assert.equal(marginalRate(70_000_000), 0.25);
});

test("tax share of a $15 payment at ₦5m projected", () => {
  // 15 USD₮ * 13.8% = 2.07 USD₮
  assert.equal(taxShareOfPayment(15_000_000n, 5_000_000), 2_070_000n);
});

test("split: big enough payment converts now", () => {
  const r = splitPayment(15_000_000n, 5_000_000);
  assert.equal(r.taxShareUsdt, 2_070_000n);
  assert.equal(r.forwardUsdt, 12_930_000n);
  assert.equal(r.convertNow, true);
});

test("split: small tax amounts carry over until $1.20", () => {
  const first = splitPayment(5_000_000n, 5_000_000); // 0.69 USD₮
  assert.equal(first.taxShareUsdt, 690_000n);
  assert.equal(first.convertNow, false);
  const second = splitPayment(5_000_000n, 5_000_000, first.pendingTaxUsdt); // 1.38 pending
  assert.equal(second.pendingTaxUsdt, 1_380_000n);
  assert.ok(second.pendingTaxUsdt >= CONVERT_THRESHOLD_USDT);
  assert.equal(second.convertNow, true);
});

test("split: income inside the tax-free band forwards everything", () => {
  const r = splitPayment(20_000_000n, 600_000);
  assert.equal(r.taxShareUsdt, 0n);
  assert.equal(r.forwardUsdt, 20_000_000n);
  assert.equal(r.convertNow, false);
});

test("forwarded + tax always equals the payment", () => {
  for (const pay of [1n, 999_999n, 15_000_000n, 123_456_789n]) {
    for (const inc of [0, 900_000, 5_000_000, 80_000_000]) {
      const r = splitPayment(pay, inc);
      assert.equal(r.forwardUsdt + r.taxShareUsdt, pay);
    }
  }
});

test("year summary", () => {
  assert.deepEqual(yearSummary(5_000_000, 500_000), {
    incomeSoFarNgn: 5_000_000,
    estimatedTaxSoFar: 690_000,
    savedNgn: 500_000,
    gapNgn: 190_000,
  });
});
