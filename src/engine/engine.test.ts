import { strict as assert } from "node:assert";
import { test } from "node:test";
import type { Address, Hex } from "viem";
import { Store, type Pot } from "../store.js";
import { Engine, SWEEP_GAS_RESERVE_USDT } from "./engine.js";
import type { ConvertResult, Ops } from "./ops.js";

const AGENT = "0x00000000000000000000000000000000000000aa" as Address;
const MAIN = "0x00000000000000000000000000000000000000b1" as Address;
const TAXW = "0x00000000000000000000000000000000000000c1" as Address;
const dep = (i: number) => `0x${(0xd00 + i).toString(16).padStart(40, "0")}` as Address;
const h = (n: number) => `0x${n.toString(16).padStart(64, "0")}` as Hex;

/**
 * In-memory chain: balances, a block counter, a Transfer log, transaction states, and switches that
 * reproduce real failures (a send rejected before broadcast, a crash after broadcast, a tx left pending).
 */
type Label = "sweep" | "forward" | "pay";
class FakeOps implements Ops {
  agentAddress = AGENT;
  usdt = new Map<string, bigint>();
  cngn = new Map<string, bigint>();
  block = 1000n;
  transfers: { token: "USDT" | "cNGN"; from: string; to: string; amount: bigint; hash: Hex; block: bigint }[] = [];
  states = new Map<Hex, "mined" | "reverted" | "pending">();
  pendingEffects = new Map<Hex, () => void>();
  txs: string[] = [];
  convertResults: ConvertResult[] = [];
  /** Send throws before broadcasting, e.g. "nonce too low" after a stale nonce read (the 30 Nov bug). */
  rejectNext = new Set<Label>();
  /** Transaction is mined, then the process dies before recording completion. */
  crashAfterBroadcast = new Set<Label>();
  /** Transaction is broadcast but not mined yet when the process dies. */
  pendingAfterBroadcast = new Set<Label>();
  convertThrows = false;
  rate = 1438.57;
  private n = 0;

  depositAddress(i: number) {
    return dep(i);
  }
  async usdtBalance(a: Address) {
    return this.usdt.get(a) ?? 0n;
  }
  async blockNumber() {
    return this.block;
  }
  async findTransfer(token: "USDT" | "cNGN", from: Address, to: Address, amount: bigint, fromBlock: bigint) {
    return this.transfers.find((t) => t.token === token && t.from === from && t.to === to && t.amount === amount && t.block >= fromBlock)?.hash ?? null;
  }
  async txState(hash: Hex) {
    return this.states.get(hash) ?? "unknown";
  }
  /** Mines every pending transaction. */
  mineAll() {
    for (const [hash, effect] of this.pendingEffects) {
      effect();
      this.states.set(hash, "mined");
    }
    this.pendingEffects.clear();
  }
  private move(map: Map<string, bigint>, from: string, to: string, amt: bigint) {
    const bal = map.get(from) ?? 0n;
    if (bal < amt) throw new Error(`insufficient ${from}`);
    map.set(from, bal - amt);
    map.set(to, (map.get(to) ?? 0n) + amt);
  }
  private send(label: Label, token: "USDT" | "cNGN", from: string, to: string, amount: bigint, extra: () => void, onBroadcast: (h: Hex) => void): Hex {
    if (this.rejectNext.delete(label)) throw new Error("nonce too low");
    const hash = h(++this.n);
    const effect = () => {
      this.move(token === "USDT" ? this.usdt : this.cngn, from, to, amount);
      extra();
      this.block += 1n;
      this.transfers.push({ token, from, to, amount, hash, block: this.block });
      this.txs.push(`${label}:${amount}`);
    };
    onBroadcast(hash);
    if (this.pendingAfterBroadcast.delete(label)) {
      this.states.set(hash, "pending");
      this.pendingEffects.set(hash, effect);
      throw new Error(`crash with ${label} pending`);
    }
    effect();
    this.states.set(hash, "mined");
    if (this.crashAfterBroadcast.delete(label)) throw new Error(`crash after ${label}`);
    return hash;
  }
  async sweep(i: number, amount: bigint, cb: (h: Hex) => void) {
    // Gas is paid in USD₮ from the reserve left behind.
    return this.send("sweep", "USDT", dep(i), AGENT, amount, () => this.usdt.set(dep(i), (this.usdt.get(dep(i)) ?? 0n) - 2_000n), cb);
  }
  async sendFromAgent(token: "USDT" | "cNGN", to: Address, amount: bigint, cb: (h: Hex) => void) {
    return this.send(token === "USDT" ? "forward" : "pay", token, AGENT, to, amount, () => {}, cb);
  }
  async convert(sell: bigint, onQuoted: (r: string, c: string) => void): Promise<ConvertResult> {
    if (this.convertThrows) throw new Error("network down");
    const r = this.convertResults.shift();
    if (r && r.status === "no_quote") return r;
    onQuoted("rfq1", "claim1");
    this.move(this.usdt, AGENT, "maker", sell);
    const out = (sell * 143857n) / 100n;
    this.cngn.set(AGENT, (this.cngn.get(AGENT) ?? 0n) + out);
    this.block += 2n; // approve + swap
    this.txs.push(`swap:${sell}`);
    return { status: "filled", rfqId: "rfq1", approveTx: h(900), swapTx: h(901), cngnOut: out, ngnPerUsd: this.rate };
  }
  async resumeConversion(): Promise<{ status: "dead" }> {
    return { status: "dead" };
  }
}

function setup(projectedIncomeNgn = 5_000_000) {
  const store = new Store(null);
  const pot: Pot = {
    id: "pot_amaka",
    label: "Amaka",
    projectedIncomeNgn,
    mainWallet: MAIN,
    taxWallet: TAXW,
    depositIndex: 0,
    depositAddress: dep(0),
    personKey: null,
    pendingTaxUsdt: "0",
    totals: { sweptUsdt: "0", forwardedUsdt: "0", taxUsdt: "0", cngnSaved: "0" },
    createdAt: "2026-11-27T00:00:00Z",
  };
  store.state.pots.push(pot);
  const ops = new FakeOps();
  let t = Date.parse("2026-11-28T10:00:00Z");
  const clock = { advance: (ms: number) => (t += ms) };
  const engine = new Engine(store, ops, () => {}, () => t);
  return { store, pot, ops, engine, clock };
}
const pay = (ops: FakeOps, usdt: bigint) => ops.usdt.set(dep(0), (ops.usdt.get(dep(0)) ?? 0n) + usdt);

test("$15 at ₦5m: sweep, forward 86.2%, convert 13.8% and pay cNGN to the tax pot", async () => {
  const { pot, ops, engine, store } = setup();
  pay(ops, 15_000_000n);
  await engine.tick();
  const swept = 15_000_000n - SWEEP_GAS_RESERVE_USDT; // 14.98
  const tax = (swept * 138_000n) / 1_000_000n; // 2.06724
  assert.equal(ops.usdt.get(MAIN), swept - tax);
  assert.equal(ops.cngn.get(TAXW), (tax * 143857n) / 100n);
  assert.equal(pot.pendingTaxUsdt, "0");
  assert.deepEqual(ops.txs, [`sweep:${swept}`, `forward:${swept - tax}`, `swap:${tax}`, `pay:${(tax * 143857n) / 100n}`]);
  assert.equal(store.state.sweeps[0].status, "done");
  assert.equal(store.state.conversions[0].status, "done");
  // Nothing left to do on the next tick.
  await engine.tick();
  assert.equal(ops.txs.length, 4);
});

test("small payments carry tax over until $1.20, then convert", async () => {
  const { pot, ops, engine } = setup();
  pay(ops, 5_000_000n);
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("swap")).length, 0);
  assert.equal(BigInt(pot.pendingTaxUsdt), (4_980_000n * 138_000n) / 1_000_000n); // 0.68724
  pay(ops, 5_000_000n);
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("swap")).length, 1);
  assert.equal(pot.pendingTaxUsdt, "0");
});

test("income inside the tax-free band: everything forwarded, nothing converted", async () => {
  const { ops, engine } = setup(600_000);
  pay(ops, 20_000_000n);
  await engine.tick();
  assert.equal(ops.usdt.get(MAIN), 20_000_000n - SWEEP_GAS_RESERVE_USDT);
  assert.equal(ops.txs.length, 2);
});

test("below the minimum, nothing moves", async () => {
  const { ops, engine } = setup();
  pay(ops, 900_000n);
  await engine.tick();
  assert.equal(ops.txs.length, 0);
});

test("no quote: tax goes back to pending, waits, then converts", async () => {
  const { pot, ops, engine, store, clock } = setup();
  ops.convertResults.push({ status: "no_quote", reason: "no_makers_online" });
  pay(ops, 15_000_000n);
  await engine.tick();
  assert.equal(store.state.conversions[0].status, "no_quote");
  assert.ok(BigInt(pot.pendingTaxUsdt) > 0n);
  assert.equal(ops.usdt.get(MAIN), 14_980_000n - BigInt(pot.pendingTaxUsdt)); // user still paid promptly
  await engine.tick(); // too early to retry
  assert.equal(store.state.conversions.length, 1);
  clock.advance(5 * 60_000 + 1);
  await engine.tick();
  assert.equal(store.state.conversions[1].status, "done");
  assert.equal(pot.pendingTaxUsdt, "0");
});

test("conversion that fails before quoting returns the tax to pending", async () => {
  const { pot, ops, engine, store } = setup();
  ops.convertThrows = true;
  pay(ops, 15_000_000n);
  await engine.tick();
  assert.equal(store.state.conversions[0].status, "failed");
  assert.ok(BigInt(pot.pendingTaxUsdt) > 1_200_000n);
  ops.convertThrows = false;
  await engine.tick();
  assert.equal(store.state.conversions[1].status, "done");
});

test("crash right after the sweep is broadcast: booked once, never swept twice", async () => {
  const { pot, ops, engine, store } = setup();
  ops.crashAfterBroadcast.add("sweep");
  pay(ops, 15_000_000n);
  await engine.tick(); // sweep mined, then the process "crashes"
  assert.equal(store.state.sweeps[0].status, "sweeping");
  await engine.tick(); // resume
  assert.equal(ops.txs.filter((t) => t.startsWith("sweep")).length, 1);
  assert.equal(pot.totals.sweptUsdt, (15_000_000n - SWEEP_GAS_RESERVE_USDT).toString());
  assert.equal(store.state.sweeps[0].status, "done");
});

test("crash right after the forward is broadcast: the user is paid once", async () => {
  const { ops, engine } = setup();
  ops.crashAfterBroadcast.add("forward");
  pay(ops, 15_000_000n);
  await engine.tick();
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("forward")).length, 1);
});

test("crash right after the cNGN payment is broadcast: the tax pot is paid once", async () => {
  const { ops, engine, store } = setup();
  ops.crashAfterBroadcast.add("pay");
  pay(ops, 15_000_000n);
  await engine.tick();
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("pay")).length, 1);
  assert.equal(store.state.conversions[0].status, "done");
});

// ---------- 30 Nov regression: a step must only count as done once its transfer is on-chain ----------

const TAX_CNGN = (swept: bigint) => (((swept * 138_000n) / 1_000_000n) * 143857n) / 100n;
const SWEPT = 15_000_000n - SWEEP_GAS_RESERVE_USDT;

test("cNGN payment rejected (stale nonce): not marked done; paid on the next tick, once", async () => {
  const { ops, engine, store, pot } = setup();
  ops.rejectNext.add("pay");
  pay(ops, 15_000_000n);
  await engine.tick();
  assert.equal(store.state.conversions[0].status, "paying");
  assert.equal(ops.cngn.get(TAXW) ?? 0n, 0n);
  assert.equal(pot.totals.cngnSaved, "0", "nothing booked as saved before it arrives");
  await engine.tick();
  assert.equal(ops.cngn.get(TAXW), TAX_CNGN(SWEPT));
  assert.equal(ops.txs.filter((t) => t.startsWith("pay")).length, 1);
  const c = store.state.conversions[0];
  assert.equal(c.status, "done");
  assert.match(String(c.payTx), /^0x/);
  assert.equal(pot.totals.cngnSaved, TAX_CNGN(SWEPT).toString());
});

test("forward rejected: not marked done; the user is paid on the next tick, once", async () => {
  const { ops, engine, store } = setup();
  ops.rejectNext.add("forward");
  pay(ops, 15_000_000n);
  await engine.tick();
  assert.equal(store.state.sweeps[0].status, "forwarding");
  assert.equal(ops.usdt.get(MAIN) ?? 0n, 0n);
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("forward")).length, 1);
  assert.equal(store.state.sweeps[0].status, "done");
  assert.match(String(store.state.sweeps[0].forwardTx), /^0x/);
});

test("sweep rejected before broadcast: nothing booked; a fresh sweep runs after the back-off", async () => {
  const { ops, engine, store, pot, clock } = setup();
  ops.rejectNext.add("sweep");
  pay(ops, 15_000_000n);
  await engine.tick();
  assert.equal(pot.totals.sweptUsdt, "0");
  assert.equal(store.state.sweeps[0].status, "failed");
  clock.advance(60_001);
  await engine.tick();
  assert.equal(pot.totals.sweptUsdt, SWEPT.toString());
  assert.equal(ops.txs.filter((t) => t.startsWith("sweep")).length, 1);
});

test("payment left pending: waits for it instead of sending again", async () => {
  const { ops, engine, store } = setup();
  ops.pendingAfterBroadcast.add("pay");
  pay(ops, 15_000_000n);
  await engine.tick();
  await engine.tick(); // still pending: must not resend
  assert.equal(ops.pendingEffects.size, 1);
  assert.equal(store.state.conversions[0].status, "paying");
  ops.mineAll();
  await engine.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("pay")).length, 1);
  assert.equal(store.state.conversions[0].status, "done");
});

test("payment dropped by the network: resent once after the grace period", async () => {
  const { ops, engine, store, clock } = setup();
  ops.pendingAfterBroadcast.add("pay");
  pay(ops, 15_000_000n);
  await engine.tick();
  ops.pendingEffects.clear(); // dropped: never mined
  ops.states.clear(); // the node no longer knows the hash
  await engine.tick(); // within the grace period: wait
  assert.equal(ops.cngn.get(TAXW) ?? 0n, 0n);
  clock.advance(3 * 60_000 + 1);
  await engine.tick();
  assert.equal(ops.cngn.get(TAXW), TAX_CNGN(SWEPT));
  assert.equal(store.state.conversions[0].status, "done");
});

test("reconcile: an old 'resumed' payment that never happened is sent, and booked once", async () => {
  const { ops, engine, store, pot } = setup();
  ops.rejectNext.add("pay");
  pay(ops, 15_000_000n);
  await engine.tick();
  // Recreate the pre-fix state: marked done and "resumed", money still in the agent wallet.
  const c = store.state.conversions[0];
  Object.assign(c, { status: "done", payTx: "resumed", payFromBlock: undefined });
  pot.totals.cngnSaved = c.cngnOut!;
  const fresh = new Engine(store, ops, () => {}, () => Date.parse("2026-11-28T10:05:00Z"));
  await fresh.tick();
  assert.equal(ops.cngn.get(TAXW), TAX_CNGN(SWEPT));
  assert.equal(ops.txs.filter((t) => t.startsWith("pay")).length, 1);
  assert.equal(c.status, "done");
  assert.match(String(c.payTx), /^0x/);
  assert.equal(pot.totals.cngnSaved, c.cngnOut);
});

test("reconcile: an old 'resumed' payment that did happen is found on-chain, not paid twice", async () => {
  const { ops, engine, store, pot } = setup();
  pay(ops, 15_000_000n);
  await engine.tick();
  const c = store.state.conversions[0];
  const real = c.payTx;
  Object.assign(c, { payTx: "resumed", payFromBlock: undefined });
  const fresh = new Engine(store, ops, () => {}, () => Date.parse("2026-11-28T10:05:00Z"));
  await fresh.tick();
  assert.equal(ops.txs.filter((t) => t.startsWith("pay")).length, 1);
  assert.equal(c.payTx, real);
  assert.equal(c.status, "done");
  assert.equal(pot.totals.cngnSaved, c.cngnOut);
});

// ---------- M5: deductions and catch-up in the split ----------

test("deductions lower the share saved from each payment", async () => {
  const { ops, engine, pot } = setup();
  pot.deductions = { rentPaidNgn: 1_500_000, pensionNgn: 400_000 }; // 11.28%
  pay(ops, 15_000_000n);
  await engine.tick();
  const swept = 15_000_000n - SWEEP_GAS_RESERVE_USDT;
  assert.equal(BigInt(pot.totals.taxUsdt), (swept * 112_800n) / 1_000_000n);
  assert.equal(ops.usdt.get(MAIN), swept - (swept * 112_800n) / 1_000_000n);
});

test("plan raised mid-year: the next payment catches up, capped at 1.5x", async () => {
  const { ops, engine, pot, clock, store } = setup();
  pay(ops, 15_000_000n);
  await engine.tick(); // saved at 13.8%
  pot.projectedIncomeNgn = 15_000_000; // now 17.2%
  clock.advance(60_000);
  pay(ops, 15_000_000n);
  await engine.tick();
  const [s1, s2] = store.state.sweeps.map((x) => BigInt(x.sweptUsdt));
  const first = (s1 * 138_000n) / 1_000_000n;
  const target = ((s1 + s2) * 172_000n) / 1_000_000n;
  const normal = (s2 * 172_000n) / 1_000_000n;
  const cap = (normal * 15n) / 10n;
  const second = target - first < cap ? target - first : cap;
  assert.equal(BigInt(pot.totals.taxUsdt), first + second);
  assert.ok(second > normal, "caught up more than the normal share");
});

// ---------- M7: invoices have their own deposit addresses ----------

function withInvoice(store: Store, amountUsdt: bigint) {
  const inv = {
    id: "inv_test",
    potId: "pot_amaka",
    clientName: "Bola Studios",
    description: "Logo design",
    amountUsdt: amountUsdt.toString(),
    depositIndex: 5,
    depositAddress: dep(5),
    createdAt: "2026-11-28T09:00:00Z",
  };
  store.state.invoices = [inv];
  return inv;
}
const payInvoice = (ops: FakeOps, usdt: bigint) => ops.usdt.set(dep(5), (ops.usdt.get(dep(5)) ?? 0n) + usdt);

test("invoice paid in full: swept from its own address, split at the pot's rate, marked paid", async () => {
  const { ops, engine, store, pot } = setup();
  const inv = withInvoice(store, 15_000_000n);
  payInvoice(ops, 15_000_000n);
  await engine.tick();
  const s = store.state.sweeps[0];
  assert.equal(s.invoiceId, inv.id);
  assert.equal(s.status, "done");
  const swept = 15_000_000n - SWEEP_GAS_RESERVE_USDT;
  assert.equal(BigInt(pot.totals.taxUsdt), (swept * 138_000n) / 1_000_000n);
  assert.equal(ops.usdt.get(MAIN), swept - (swept * 138_000n) / 1_000_000n);
  const { invoiceStatus, invoiceReceived } = await import("../invoices.js");
  assert.equal(invoiceReceived(store.state, inv), 15_000_000n);
  assert.equal(invoiceStatus(store.state, inv), "paid");
});

test("invoice part-paid, then paid: two sweeps, status follows", async () => {
  const { ops, engine, store, clock } = setup();
  const inv = withInvoice(store, 20_000_000n);
  const { invoiceStatus } = await import("../invoices.js");
  assert.equal(invoiceStatus(store.state, inv), "unpaid");
  payInvoice(ops, 8_000_000n);
  await engine.tick();
  assert.equal(invoiceStatus(store.state, inv), "part_paid");
  clock.advance(60_000);
  payInvoice(ops, 12_000_000n);
  await engine.tick();
  assert.equal(store.state.sweeps.filter((x) => x.invoiceId === inv.id).length, 2);
  // Reserve gas comes out of the 0.02 left behind, so the total is within a cent.
  assert.equal(invoiceStatus(store.state, inv), "paid");
});

test("pot address and invoice address both paid: one at a time, both swept, totals include both", async () => {
  const { ops, engine, store, pot } = setup();
  withInvoice(store, 10_000_000n);
  pay(ops, 15_000_000n);
  payInvoice(ops, 10_000_000n);
  await engine.tick(); // pot address first
  await engine.tick(); // then the invoice
  assert.equal(store.state.sweeps.length, 2);
  assert.equal(store.state.sweeps[0].invoiceId, undefined);
  assert.equal(store.state.sweeps[1].invoiceId, "inv_test");
  const total = store.state.sweeps.reduce((s, x) => s + BigInt(x.sweptUsdt), 0n);
  assert.equal(BigInt(pot.totals.sweptUsdt), total);
  assert.ok(store.state.sweeps.every((x) => x.status === "done"));
});
