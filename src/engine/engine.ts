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
import type { Hex } from "viem";
import { CONVERT_THRESHOLD_USDT, splitPayment } from "../tax/nigeria2026.js";
import { rateIncomeNgn } from "../people.js";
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

export type Log = (msg: string) => void;

export class Engine {
  constructor(
    private readonly store: Store,
    private readonly ops: Ops,
    private readonly log: Log = console.log,
    private readonly now: () => number = Date.now,
  ) {}

  async tick(): Promise<void> {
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

    const balance = await this.ops.usdtBalance(pot.depositAddress);
    if (balance < MIN_SWEEP_USDT + SWEEP_GAS_RESERVE_USDT) return;

    const swept = balance - SWEEP_GAS_RESERVE_USDT;
    const split = splitPayment(swept, rateIncomeNgn(this.store.state, pot));
    const now = new Date(this.now()).toISOString();
    const sweep: Sweep = {
      id: this.store.newId("sw"),
      potId: pot.id,
      status: "detected",
      sweptUsdt: swept.toString(),
      taxUsdt: split.taxShareUsdt.toString(),
      forwardUsdt: split.forwardUsdt.toString(),
      createdAt: now,
      updatedAt: now,
    };
    this.store.state.sweeps.push(sweep);
    this.store.save();
    this.log(`[${pot.label}] ${fmt(swept)} USD₮ arrived: tax ${fmt(split.taxShareUsdt)}, forward ${fmt(split.forwardUsdt)}`);
    await this.runSweep(sweep);
  }

  private async runSweep(s: Sweep): Promise<void> {
    const pot = this.store.pot(s.potId);
    try {
      if (s.status === "detected") {
        s.sweepNonce = await this.ops.depositNonce(pot.depositIndex);
        this.set(s, "sweeping");
      }
      if (s.status === "sweeping") {
        const nonce = await this.ops.depositNonce(pot.depositIndex);
        if (nonce > (s.sweepNonce ?? Number.MAX_SAFE_INTEGER)) {
          s.sweepTx ??= "resumed";
        } else {
          s.sweepTx = await this.ops.sweep(pot.depositIndex, BigInt(s.sweptUsdt), s.sweepNonce!, (h) => {
            s.sweepTx = h;
            this.store.save();
          });
        }
        // Book the money exactly once, on the sweeping -> swept transition.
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
        s.forwardNonce = await this.ops.agentNonce();
        this.set(s, "forwarding");
      }
      if (s.status === "forwarding") {
        const nonce = await this.ops.agentNonce();
        if (nonce > (s.forwardNonce ?? Number.MAX_SAFE_INTEGER)) {
          s.forwardTx ??= "resumed";
        } else {
          s.forwardTx = await this.ops.sendFromAgent("USDT", pot.mainWallet, BigInt(s.forwardUsdt), s.forwardNonce!, (h) => {
            s.forwardTx = h;
            this.store.save();
          });
        }
        pot.totals.forwardedUsdt = add(pot.totals.forwardedUsdt, s.forwardUsdt);
        this.set(s, "done");
        this.log(`[${pot.label}] forwarded ${fmt(BigInt(s.forwardUsdt))} USD₮ to main wallet: ${s.forwardTx}`);
      }
    } catch (e) {
      // Only a sweep that never left "detected"/"sweeping" without broadcasting can safely fail;
      // anything already booked stays in its state and is resumed next tick.
      if (s.status === "sweeping" && !s.sweepTx) {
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
      if (c.status === "converted") {
        c.payNonce = await this.ops.agentNonce();
        this.set(c, "paying");
      }
      if (c.status === "paying") {
        const nonce = await this.ops.agentNonce();
        if (nonce > (c.payNonce ?? Number.MAX_SAFE_INTEGER)) {
          c.payTx ??= "resumed";
        } else {
          c.payTx = await this.ops.sendFromAgent("cNGN", pot.taxWallet, BigInt(c.cngnOut ?? "0"), c.payNonce!, (h) => {
            c.payTx = h;
            this.store.save();
          });
        }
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
