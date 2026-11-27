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

/** In-memory chain: balances, nonces, and switches to simulate failures. */
class FakeOps implements Ops {
  usdt = new Map<string, bigint>();
  cngn = new Map<string, bigint>();
  nonces = new Map<string, number>();
  txs: string[] = [];
  convertResults: ConvertResult[] = [];
  crashAfterBroadcast = new Set<string>(); // "sweep" | "forward" | "pay"
  convertThrows = false;
  rate = 1438.57;
  private n = 0;

  depositAddress(i: number) {
    return dep(i);
  }
  async usdtBalance(a: Address) {
    return this.usdt.get(a) ?? 0n;
  }
  async depositNonce(i: number) {
    return this.nonces.get(dep(i)) ?? 0;
  }
  async agentNonce() {
    return this.nonces.get(AGENT) ?? 0;
  }
  private move(map: Map<string, bigint>, from: string, to: string, amt: bigint) {
    const bal = map.get(from) ?? 0n;
    if (bal < amt) throw new Error(`insufficient ${from}`);
    map.set(from, bal - amt);
    map.set(to, (map.get(to) ?? 0n) + amt);
  }
  private mine(sender: string, nonce: number, label: string, effect: () => void, onBroadcast: (h: Hex) => void): Hex {
    const current = this.nonces.get(sender) ?? 0;
    if (nonce !== current) throw new Error(`nonce ${nonce} != ${current}`);
    effect();
    this.nonces.set(sender, current + 1);
    const hash = h(++this.n);
    this.txs.push(label);
    onBroadcast(hash);
    if (this.crashAfterBroadcast.delete(label.split(":")[0])) throw new Error(`crash after ${label}`);
    return hash;
  }
  async sweep(i: number, amount: bigint, nonce: number, cb: (h: Hex) => void) {
    // Gas is paid in USD₮ from the reserve left behind.
    return this.mine(dep(i), nonce, `sweep:${amount}`, () => {
      this.move(this.usdt, dep(i), AGENT, amount);
      this.usdt.set(dep(i), (this.usdt.get(dep(i)) ?? 0n) - 2_000n);
    }, cb);
  }
  async sendFromAgent(token: "USDT" | "cNGN", to: Address, amount: bigint, nonce: number, cb: (h: Hex) => void) {
    const label = token === "USDT" ? "forward" : "pay";
    return this.mine(AGENT, nonce, `${label}:${amount}`, () => this.move(token === "USDT" ? this.usdt : this.cngn, AGENT, to, amount), cb);
  }
  async convert(sell: bigint, onQuoted: (r: string, c: string) => void): Promise<ConvertResult> {
    if (this.convertThrows) throw new Error("network down");
    const r = this.convertResults.shift();
    if (r && r.status === "no_quote") return r;
    onQuoted("rfq1", "claim1");
    this.move(this.usdt, AGENT, "maker", sell);
    const out = (sell * 143857n) / 100n;
    this.cngn.set(AGENT, (this.cngn.get(AGENT) ?? 0n) + out);
    this.nonces.set(AGENT, (this.nonces.get(AGENT) ?? 0) + 2); // approve + swap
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
