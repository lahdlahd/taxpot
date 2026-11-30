import assert from "node:assert/strict";
import { test } from "node:test";
import { taxPlan, taxShareWithCatchUp, trackStatus } from "./plan.js";
import { Store, type Pot } from "./store.js";

const RATE_138 = 138_000n; // 13.8% in ppm

test("catch-up: on track, a payment's share is just the normal share", () => {
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 0n, 0n), 1_380_000n);
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 10_000_000n, 1_380_000n), 1_380_000n);
});

test("catch-up: behind, saves more, but never more than 1.5x the normal share", () => {
  // $100 received with only $5 saved at 13.8% (target $13.80): $8.80 behind.
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 100_000_000n, 5_000_000n), 2_070_000n); // capped at 1.5 × 1.38
  // Slightly behind: makes up the whole gap.
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 10_000_000n, 1_000_000n), 1_760_000n);
});

test("catch-up: ahead, saves less until level, never below zero", () => {
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 10_000_000n, 2_000_000n), 760_000n);
  assert.equal(taxShareWithCatchUp(10_000_000n, RATE_138, 10_000_000n, 9_000_000n), 0n);
  assert.equal(taxShareWithCatchUp(10_000_000n, 0n, 0n, 0n), 0n);
});

function pot(over: Partial<Pot> = {}): Pot {
  return {
    id: "pot_a", label: "A", projectedIncomeNgn: 5_000_000, mainWallet: "0x1", taxWallet: "0x2", depositIndex: 0,
    depositAddress: "0x3", personKey: null, pendingTaxUsdt: "0",
    totals: { sweptUsdt: "0", forwardedUsdt: "0", taxUsdt: "0", cngnSaved: "0" }, createdAt: "2026-11-01T00:00:00Z", ...over,
  } as Pot;
}

test("plan: deductions lower the rate; Self-verified pots use the person's combined income and deductions", () => {
  const s = new Store(null).state;
  const a = pot({ deductions: { rentPaidNgn: 1_500_000, pensionNgn: 400_000 } });
  s.pots.push(a);
  assert.equal(taxPlan(s, a).ratePpm, 112_800n);
  const b = pot({ id: "pot_b", personKey: "7" });
  const c = pot({ id: "pot_c", personKey: "7" });
  s.pots.push(b, c);
  s.people = [{ key: "7", calls: [], createdAt: "", deductions: { rentPaidNgn: 2_000_000 },
    streams: [{ agentAddress: "0xa", agentId: "1", potId: "pot_b", incomeNgn: 3_000_000, createdAt: "", updatedAt: "" },
              { agentAddress: "0xb", agentId: "2", potId: "pot_c", incomeNgn: 3_000_000, createdAt: "", updatedAt: "" }] } as never];
  const plan = taxPlan(s, b);
  assert.equal(plan.grossNgn, 6_000_000);
  assert.equal(plan.chargeableNgn, 5_600_000); // 6m − 400k rent relief
  assert.equal(plan.group.length, 2);
  assert.ok(plan.personal);
});

test("status: on track, behind after the plan goes up, ahead after deductions are added", () => {
  const s = new Store(null).state;
  const p = pot({ totals: { sweptUsdt: "100000000", forwardedUsdt: "86200000", taxUsdt: "13800000", cngnSaved: "0" } });
  s.pots.push(p);
  assert.equal(trackStatus(taxPlan(s, p)).state, "on_track");
  p.projectedIncomeNgn = 15_000_000; // 17.2%: target $17.20, saved $13.80
  const behind = trackStatus(taxPlan(s, p));
  assert.equal(behind.state, "behind");
  assert.equal(behind.gapUsdt, 3_400_000n);
  p.projectedIncomeNgn = 5_000_000;
  p.deductions = { rentPaidNgn: 2_500_000, workExpensesNgn: 1_000_000 }; // chargeable 3.5m → 420k → 8.4%
  assert.equal(trackStatus(taxPlan(s, p)).state, "ahead");
});
