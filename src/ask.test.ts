import assert from "node:assert/strict";
import { test } from "node:test";
import { answer, classify, parseNaira, SUGGESTED } from "./ask.js";
import { Store, type Pot } from "./store.js";
import { potRecords } from "./web/records.js";

function seeded() {
  const s = new Store(null).state;
  s.pots.push({
    id: "pot_ask1", label: "Tunde", projectedIncomeNgn: 5_000_000, deductions: { rentPaidNgn: 1_500_000, pensionNgn: 400_000 },
    mainWallet: "0x1", taxWallet: "0x2", depositIndex: 0, depositAddress: "0x3", personKey: null, pendingTaxUsdt: "0",
    totals: { sweptUsdt: "10980000", forwardedUsdt: "9741456", taxUsdt: "1238544", cngnSaved: "1789097502" }, createdAt: "2026-12-01T14:00:00Z",
  } as Pot);
  s.sweeps.push({ id: "sw1", potId: "pot_ask1", status: "done", sweptUsdt: "10980000", taxUsdt: "1238544", forwardUsdt: "9741456", sweepTx: "0xac14f15c2fcf09d85456721eaaca887cd4033c5c4520a99eae8c70160874a491", createdAt: "2026-12-01T14:31:00Z", updatedAt: "" });
  s.conversions.push({ id: "cv1", potId: "pot_ask1", status: "done", sellUsdt: "1238544", cngnOut: "1789097502", ngnPerUsd: 1444.52, createdAt: "2026-12-01T14:31:10Z", updatedAt: "" });
  return potRecords(s, "pot_ask1")!;
}

test("the four suggested questions reach the right answers", () => {
  assert.deepEqual(SUGGESTED.map(classify), ["saved", "why_taken", "year_end", "deductions"]);
  assert.equal(classify("what's my rate?"), "rate");
  assert.equal(classify("hello"), "unknown");
});

test("reads naira amounts the way people write them", () => {
  assert.equal(parseNaira("can I claim rent of 1.2m"), 1_200_000);
  assert.equal(parseNaira("rent is ₦800k"), 800_000);
  assert.equal(parseNaira("I pay 1,500,000 rent"), 1_500_000);
  assert.equal(parseNaira("can I claim my rent?"), null);
});

test("saved: totals, progress against the year, status", () => {
  const a = answer(seeded(), "How much tax have I saved this year?");
  const text = a.paragraphs.join(" ");
  assert.match(text, /paid \$10\.98 through TaxPot in 1 payment/);
  assert.match(text, /saved ₦1,789 in cNGN/);
  assert.match(text, /estimated tax for 2026 is ₦564,000/);
  assert.match(text, /on track/);
});

test("why taken: the last payment's numbers, the plan's working and the proof link", () => {
  const a = answer(seeded(), "Why was tax taken from my last payment?");
  const text = a.paragraphs.join(" ");
  assert.match(text, /\$10\.98\. TaxPot set aside \$1\.24 \(about ₦1,789\), which is 11\.3%/);
  assert.match(text, /₦5,000,000 projected income − ₦700,000 deductions = ₦4,300,000 chargeable/);
  assert.ok(a.links.some((l) => l.href.includes("celoscan.io/tx/0xac14")));
});

test("year end: tax on income so far after deductions, against what's saved", () => {
  const text = answer(seeded(), "How much would I owe if the year ended today?").paragraphs.join(" ");
  // $10.98 × 1444.52 ≈ ₦15,861, below the deductions, so ₦0 tax.
  assert.match(text, /about ₦15,861/);
  assert.match(text, /tax about ₦0/);
  assert.match(text, /₦1,789 ahead/);
});

test("deductions: the rule, what's claimed, and the effect of a new amount", () => {
  const a = answer(seeded(), "Can I claim my rent of ₦2.5m?");
  const text = a.paragraphs.join(" ");
  assert.match(text, /20% of the rent you pay/);
  assert.match(text, /You currently claim: Rent paid this year ₦300,000, Pension contributions ₦400,000/);
  // 2.5m rent → 500k relief (cap) + 400k pension = 900k; chargeable 4.1m → 330k + 18% × 1.1m = 528k → 10.6%.
  assert.match(text, /chargeable income would be ₦4,100,000, tax about ₦528,000 \(instead of ₦564,000\).*10\.6% of each payment instead of 11\.3%/);
  assert.ok(a.links.some((l) => l.href.startsWith("/dashboard#")));
  assert.match(answer(seeded(), "can I deduct my laptop and data?").paragraphs[0], /wholly and exclusively/);
});

test("unknown questions get the suggestions as links", () => {
  const a = answer(seeded(), "hello");
  assert.equal(a.intent, "unknown");
  assert.equal(a.links.length, 4);
  assert.match(a.links[0].href, /^\/pot\/pot_ask1\/ask\?q=/);
});
