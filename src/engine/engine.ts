/**
 * The split engine. One `tick()` does, in order and one step at a time:
 *   1. finish anything that was in flight when the agent last stopped;
 *   2. sweep new USD₮ from each pot's deposit address to the agent wallet;
 *   3. forward the user's share in USD₮ to their main wallet;
 *   4. convert pending tax (>= $1.20) to cNGN on Textile and pay it to their tax-pot wallet.
 *
 * Crash safety: before each transaction we save the sender's nonce. On restart, if that nonce
 * has been used, the transaction was mined and we move on instead of sending it again.
 * Everything runs sequentially, so no two agent-wallet transactions are ever in flight together.
 */
import type { Address, Hex } from "viem";
import { CONVERT_THRESHOLD_USDT } from "../tax/nigeria2026.js";
import { groupTotals, taxPlan, taxShareWithCatchUp } from "../plan.js";
import { add, type Conversion, type Pot, type Store, type Sweep } from "../store.js";
import type { Ops } from "./ops.js";

/** Smallest deposit balance worth sweeping. */
export const MIN_SWEEP_USDT = 1_000_000n; // 1.00 USD₮
/** Left at the deposit address to pay the sweep's own gas in USD₮ (actual cost is ~0.002). */
export const SWEEP_GAS_RESERVE_USDT = 20_000n; // 0.02 USD₮
/** Wait before retrying a conversion after Textile returns no quote. */
export const NO_QUOTE_RETRY_MS = 5 * 60_000;
/** Wait before retrying a pot whose last sweep failed. */
export const FAILED_SWEEP_BACKOFF_MS = 60_000;
/** A hash we broadcast that the node doesn't know yet is treated as in flight for this long. */
export const BROADCAST_GRACE_MS = 3 * 60_000;
/** How far before a record's creation the reconcile search starts (Celo makes about one block a second). */
export const RECONCILE_MARGIN_BLOCKS = 600n;

export type Log = (msg: string) => void;

export class Engine {
  constructor(
    private readonly store: Store,
    private readonly ops: Ops,
    private readonly log: Log = console.log,
    private readonly now: () => number = Date.now,
  ) {}

  private reconciled = false;

  async tick(): Promise<void> {
    await this.reconcile();
    await this.resume();
    for (const pot of this.store.state.pots) {
      await this.maybeSweep(pot);
    }
    for (const pot of this.store.state.pots) {
      await this.maybeConvert(pot);
    }
  }

  // ---------- step 1: resume ----------

  private async resume(): Promise<void> {
    for (const s of this.store.state.sweeps) {
      if (s.status === "detected" || s.status === "sweeping" || s.status === "swept" || s.status === "forwarding") {
        await this.runSweep(s);
      }
    }
    for (const c of this.store.state.conversions) {
      if (c.status === "converting" || c.status === "converted" || c.status === "paying") {
        await this.runConversion(c);
      }
    }
  }

  // ---------- step 2 + 3: sweep and forward ----------

  private async maybeSweep(pot: Pot): Promise<void> {
    const sweeps = this.store.state.sweeps.filter((s) => s.potId === pot.id);
    if (sweeps.some((s) => s.status !== "done" && s.status !== "failed")) return;
    const lastFailed = sweeps.filter((s) => s.status === "failed").at(-1);
    if (lastFailed && this.now() - Date.parse(lastFailed.updatedAt) < FAILED_SWEEP_BACKOFF_MS) return;

    // Watched addresses: the pot's own, then each of its invoices (M7). One sweep at a time per pot,
    // so the plan's totals (and catch-up) always include every earlier payment.
    let source: { address: Address; invoiceId?: string } | null = null;
    let balance = 0n;
    for (const src of this.sources(pot)) {
      const b = await this.ops.usdtBalance(src.address);
      if (b >= MIN_SWEEP_USDT + SWEEP_GAS_RESERVE_USDT) {
        source = src;
        balance = b;
        break;
      }
    }
    if (!source) return;

    const swept = balance - SWEEP_GAS_RESERVE_USDT;
    // The plan (income − deductions, per person when Self-verified) sets the rate; catch-up corrects past under- or over-saving.
    const plan = taxPlan(this.store.state, pot);
    const before = groupTotals(plan);
    const taxShareUsdt = taxShareWithCatchUp(swept, plan.ratePpm, before.receivedUsdt, before.savedUsdt);
    const split = { taxShareUsdt, forwardUsdt: swept - taxShareUsdt };
    const now = new Date(this.now()).toISOString();
    const sweep: Sweep = {
      id: this.store.newId("sw"),
      potId: pot.id,
      ...(source.invoiceId ? { invoiceId: source.invoiceId } : {}),
      status: "detected",
      sweptUsdt: swept.toString(),
      taxUsdt: split.taxShareUsdt.toString(),
      forwardUsdt: split.forwardUsdt.toString(),
      createdAt: now,
      updatedAt: now,
    };
    this.store.state.sweeps.push(sweep);
    this.store.save();
    this.log(`[${pot.label}]${source.invoiceId ? ` invoice ${source.invoiceId}:` : ""} ${fmt(swept)} USD₮ arrived: tax ${fmt(split.taxShareUsdt)}, forward ${fmt(split.forwardUsdt)}`);
    await this.runSweep(sweep);
  }

  /** Addresses whose USD₮ belongs to this pot: its own deposit address, then its invoices'. */
  private sources(pot: Pot): { address: Address; index: number; invoiceId?: string }[] {
    const list: { address: Address; index: number; invoiceId?: string }[] = [{ address: pot.depositAddress, index: pot.depositIndex }];
    for (const inv of this.store.state.invoices ?? []) {
      if (inv.potId === pot.id) list.push({ address: inv.depositAddress, index: inv.depositIndex, invoiceId: inv.id });
    }
    return list;
  }

  private async runSweep(s: Sweep): Promise<void> {
    const pot = this.store.pot(s.potId);
    const inv = s.invoiceId ? (this.store.state.invoices ?? []).find((i) => i.id === s.invoiceId) : undefined;
    if (s.invoiceId && !inv) throw new Error(`sweep ${s.id}: invoice ${s.invoiceId} not found`);
    const from = inv ? { address: inv.depositAddress, index: inv.depositIndex } : { address: pot.depositAddress, index: pot.depositIndex };
    try {
      if (s.status === "detected") this.set(s, "sweeping");
      if (s.status === "sweeping") {
        const hash = await this.transferStep(
          s,
          { hash: "sweepTx", fromBlock: "sweepFromBlock", sentAt: "sweepSentAt" },
          { token: "USDT", from: from.address, to: this.ops.agentAddress, amount: BigInt(s.sweptUsdt) },
          (cb) => this.ops.sweep(from.index, BigInt(s.sweptUsdt), cb),
        );
        if (!hash) return; // still pending on-chain; check again next tick
        s.sweepTx = hash;
        // Book the money exactly once, on the proven sweeping -> swept transition.
        pot.pendingTaxUsdt = add(pot.pendingTaxUsdt, s.taxUsdt);
        pot.totals.sweptUsdt = add(pot.totals.sweptUsdt, s.sweptUsdt);
        pot.totals.taxUsdt = add(pot.totals.taxUsdt, s.taxUsdt);
        this.set(s, "swept");
        this.log(`[${pot.label}] swept to agent: ${s.sweepTx}`);
      }
      if (s.status === "swept") {
        if (BigInt(s.forwardUsdt) === 0n) {
          this.set(s, "done");
          return;
        }
        this.set(s, "forwarding");
      }
      if (s.status === "forwarding") {
        const hash = await this.transferStep(
          s,
          { hash: "forwardTx", fromBlock: "forwardFromBlock", sentAt: "forwardSentAt" },
          { token: "USDT", from: this.ops.agentAddress, to: pot.mainWallet, amount: BigInt(s.forwardUsdt) },
          (cb) => this.ops.sendFromAgent("USDT", pot.mainWallet, BigInt(s.forwardUsdt), cb),
        );
        if (!hash) return;
        s.forwardTx = hash;
        pot.totals.forwardedUsdt = add(pot.totals.forwardedUsdt, s.forwardUsdt);
        this.set(s, "done");
        this.log(`[${pot.label}] forwarded ${fmt(BigInt(s.forwardUsdt))} USD₮ to main wallet: ${s.forwardTx}`);
      }
    } catch (e) {
      // Only a sweep that never left "detected"/"sweeping" without broadcasting can safely fail;
      // anything already booked stays in its state and is resumed next tick.
      if (s.status === "sweeping" && !s.sweepTx && !s.sweepSentAt) {
        s.error = String(e);
        this.set(s, "failed");
      }
      this.log(`[${pot.label}] sweep ${s.id} error: ${e}`);
    }
  }

  // ---------- step 4: convert tax to cNGN and pay the tax pot ----------

  private async maybeConvert(pot: Pot): Promise<void> {
    const mine = this.store.state.conversions.filter((c) => c.potId === pot.id);
    if (mine.some((c) => c.status === "converting" || c.status === "converted" || c.status === "paying")) return;
    const lastNoQuote = mine.filter((c) => c.status === "no_quote").at(-1);
    if (lastNoQuote?.retryAt && this.now() < Date.parse(lastNoQuote.retryAt)) return;

    const pending = BigInt(pot.pendingTaxUsdt);
    if (pending < CONVERT_THRESHOLD_USDT) return;

    const now = new Date(this.now()).toISOString();
    const c: Conversion = { id: this.store.newId("cv"), potId: pot.id, status: "converting", sellUsdt: pending.toString(), createdAt: now, updatedAt: now };
    // Reserve the pending tax for this conversion; it goes back to pending if the conversion doesn't happen.
    pot.pendingTaxUsdt = "0";
    this.store.state.conversions.push(c);
    this.store.save();
    this.log(`[${pot.label}] converting ${fmt(pending)} USD₮ of tax to cNGN`);
    await this.runConversion(c);
  }

  private async runConversion(c: Conversion): Promise<void> {
    const pot = this.store.pot(c.potId);
    try {
      if (c.status === "converting") {
        const result = c.rfqId
          ? await this.ops.resumeConversion(c.rfqId, c.claimToken ?? "")
          : await this.ops.convert(BigInt(c.sellUsdt), (rfqId, claimToken) => {
              c.rfqId = rfqId;
              c.claimToken = claimToken;
              this.store.save();
            });
        if (result.status === "dead") {
          this.giveBack(c, pot, "quote expired without a fill");
          return;
        }
        if (result.status === "no_quote") {
          c.retryAt = new Date(this.now() + Math.max(result.retryAfterMs ?? 0, NO_QUOTE_RETRY_MS)).toISOString();
          this.giveBack(c, pot, `no quote: ${result.reason}`, "no_quote");
          return;
        }
        c.approveTx = result.approveTx;
        c.swapTx = result.swapTx;
        c.cngnOut = result.cngnOut.toString();
        c.ngnPerUsd = result.ngnPerUsd;
        this.set(c, "converted");
        this.log(`[${pot.label}] swapped ${fmt(BigInt(c.sellUsdt))} USD₮ -> ${fmt(result.cngnOut)} cNGN: ${c.swapTx}`);
      }
      if (c.status === "converted") this.set(c, "paying");
      if (c.status === "paying") {
        const hash = await this.transferStep(
          c,
          { hash: "payTx", fromBlock: "payFromBlock", sentAt: "paySentAt" },
          { token: "cNGN", from: this.ops.agentAddress, to: pot.taxWallet, amount: BigInt(c.cngnOut ?? "0") },
          (cb) => this.ops.sendFromAgent("cNGN", pot.taxWallet, BigInt(c.cngnOut ?? "0"), cb),
        );
        if (!hash) return;
        c.payTx = hash;
        pot.totals.cngnSaved = add(pot.totals.cngnSaved, c.cngnOut ?? "0");
        this.set(c, "done");
        this.log(`[${pot.label}] paid ${fmt(BigInt(c.cngnOut ?? "0"))} cNGN into the tax pot: ${c.payTx}`);
      }
    } catch (e) {
      if (c.status === "converting" && !c.rfqId) {
        this.giveBack(c, pot, String(e));
      }
      this.log(`[${pot.label}] conversion ${c.id} error: ${e}`);
    }
  }

  /**
   * One money-moving step, decided by on-chain proof rather than nonce arithmetic:
   *   1. record the current block BEFORE the first send (proof is searched from there);
   *   2. a hash we broadcast that is mined -> done; still pending (or just sent) -> wait;
   *   3. otherwise look for a matching Transfer on-chain since that block -> done;
   *   4. otherwise (never sent, rejected, dropped) send now.
   * Returns the proven hash, or null when the answer is "not yet".
   */
  private async transferStep<T extends object>(
    rec: T,
    keys: { hash: keyof T; fromBlock: keyof T; sentAt: keyof T },
    proof: { token: "USDT" | "cNGN"; from: Address; to: Address; amount: bigint },
    send: (onBroadcast: (h: Hex) => void) => Promise<Hex>,
  ): Promise<Hex | null> {
    const r = rec as Record<string, unknown>;
    const [hk, bk, sk] = [keys.hash, keys.fromBlock, keys.sentAt] as string[];
    if (!r[bk]) {
      r[bk] = (await this.ops.blockNumber()).toString();
      this.store.save();
    }
    const known = r[hk];
    if (typeof known === "string" && known.startsWith("0x")) {
      const state = await this.ops.txState(known as Hex);
      if (state === "mined") return known as Hex;
      const recent = typeof r[sk] === "string" && this.now() - Date.parse(r[sk] as string) < BROADCAST_GRACE_MS;
      if (state === "pending" || (state === "unknown" && recent)) return null;
    }
    const found = await this.ops.findTransfer(proof.token, proof.from, proof.to, proof.amount, BigInt(r[bk] as string));
    if (found) return found;
    r[hk] = undefined;
    return send((h) => {
      r[hk] = h;
      r[sk] = new Date(this.now()).toISOString();
      this.store.save();
    });
  }

  /**
   * Old state files marked some steps "resumed" from a nonce comparison, which a stale RPC read could
   * fake (30 Nov: a cNGN payment was marked done but never sent). Put every such step back in flight,
   * searching for proof from shortly before it was created, so the engine either finds the transfer
   * or sends it. Runs once per process.
   */
  async reconcile(): Promise<void> {
    if (this.reconciled) return;
    const latest = await this.ops.blockNumber();
    const blockNear = (iso: string) => {
      const secs = BigInt(Math.max(0, Math.floor((this.now() - Date.parse(iso)) / 1000)));
      const b = latest - secs - RECONCILE_MARGIN_BLOCKS;
      return (b > 0n ? b : 0n).toString();
    };
    for (const s of this.store.state.sweeps) {
      if (s.sweepTx === "resumed") {
        s.error = "sweep was marked resumed without proof; check manually";
        this.log(`RECONCILE: sweep ${s.id} has no proven sweep hash; leaving it for a manual check`);
      }
      if (s.status === "done" && s.forwardTx === "resumed") {
        const pot = this.store.pot(s.potId);
        pot.totals.forwardedUsdt = (BigInt(pot.totals.forwardedUsdt) - BigInt(s.forwardUsdt)).toString();
        s.forwardTx = undefined;
        s.forwardFromBlock = blockNear(s.createdAt);
        s.status = "forwarding";
        this.log(`RECONCILE: sweep ${s.id} forward unproven; re-checking from block ${s.forwardFromBlock}`);
      }
    }
    for (const c of this.store.state.conversions) {
      if (c.status === "done" && c.payTx === "resumed") {
        const pot = this.store.pot(c.potId);
        pot.totals.cngnSaved = (BigInt(pot.totals.cngnSaved) - BigInt(c.cngnOut ?? "0")).toString();
        c.payTx = undefined;
        c.payFromBlock = blockNear(c.createdAt);
        c.status = "paying";
        this.log(`RECONCILE: conversion ${c.id} payment unproven; re-checking from block ${c.payFromBlock}`);
      }
    }
    this.store.save();
    this.reconciled = true;
  }

  private giveBack(c: Conversion, pot: Pot, reason: string, status: "failed" | "no_quote" = "failed"): void {
    pot.pendingTaxUsdt = add(pot.pendingTaxUsdt, c.sellUsdt);
    c.reason = reason;
    this.set(c, status);
    this.log(`[${pot.label}] ${status}: ${reason}; ${fmt(BigInt(c.sellUsdt))} USD₮ back to pending`);
  }

  private set<T extends Sweep | Conversion>(x: T, status: T["status"]): void {
    x.status = status;
    x.updatedAt = new Date(this.now()).toISOString();
    this.store.save();
  }
}

function fmt(v: bigint): string {
  const s = v.toString().padStart(7, "0");
  return `${s.slice(0, -6)}.${s.slice(-6)}`;
}

export type { Hex };
