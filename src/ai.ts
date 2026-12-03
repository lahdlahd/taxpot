/**
 * Ask TaxPot (M8, part 2): free-text questions answered by an AI model bought per call through buy
 * (Celo's agent marketplace), paid by the agent wallet over x402 in USD₮.
 *
 * - Service: Cencori chat completion via gateway.usebuy.ai, $0.01 per call, x402 on Celo (the gateway
 *   has answered with both v1 and v2, so both are registered),
 *   offers USDC / USDT / USAT; TaxPot pays in USD₮ only (policy below), capped at 2 cents a call.
 * - Only signed-in owners can ask, by pressing a button (POST): visitors and crawlers can't spend.
 * - Limits: 10 questions per account per day, 100 per day overall (in memory; resets on restart).
 * - The model sees a short summary of the pot and the 2026 rules, never keys or wallet addresses.
 */
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { ExactEvmSchemeV1 } from "@x402/evm/exact/v1/client";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { getAddress, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { TOKENS } from "./lib/config.js";
import type { PotRecords } from "./web/records.js";

export const AI_PRICE_CAP_ATOMIC = 20_000n; // refuse any offer above 2 cents
export const AI_PER_ACCOUNT_PER_DAY = 10;
export const AI_GLOBAL_PER_DAY = 100;

export interface AiReply {
  text: string;
  /** x402 settlement transaction, when the payment response carried one. */
  paymentTx?: string;
}

export type AiAsk = (system: string, user: string) => Promise<AiReply>;

/** Calls an OpenAI-style chat completion endpoint sold over x402, paying with the agent's key in USD₮. */
export function buyChat(agentKey: Hex, url: string, model: string, fetchImpl: typeof fetch = fetch): AiAsk {
  const account = privateKeyToAccount(agentKey);
  const usdt = getAddress(TOKENS.USDT.address).toLowerCase();
  const client = new x402Client()
    .register("eip155:42220", new ExactEvmScheme(account))
    .registerV1("celo", new ExactEvmSchemeV1(account))
    .registerPolicy((_v, reqs) =>
      reqs.filter((r) => {
        const req = r as unknown as { asset?: string; maxAmountRequired?: string; amount?: string };
        const amount = BigInt(req.maxAmountRequired ?? req.amount ?? "0");
        return (req.asset ?? "").toLowerCase() === usdt && amount > 0n && amount <= AI_PRICE_CAP_ATOMIC;
      }),
    );
  const pay = wrapFetchWithPayment(fetchImpl, client);
  return async (system, user) => {
    const res = await pay(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ model, max_tokens: 1024, temperature: 0.2, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    });
    const raw = await res.text();
    if (!res.ok) throw new Error(`AI service answered ${res.status}: ${raw.slice(0, 200)}`);
    let text = "";
    try {
      const j = JSON.parse(raw);
      text = j?.choices?.[0]?.message?.content ?? j?.output_text ?? j?.content ?? "";
    } catch {
      text = raw;
    }
    if (!text.trim()) throw new Error("The AI service returned an empty answer.");
    const header = res.headers.get("payment-response") ?? res.headers.get("x-payment-response");
    let paymentTx: string | undefined;
    if (header) {
      try {
        paymentTx = (decodePaymentResponseHeader(header) as { transaction?: string }).transaction;
      } catch {}
    }
    return { text: text.trim().slice(0, 4000), paymentTx };
  };
}

/** Per-account and global daily limits (UTC days). */
export class AiBudget {
  private day = "";
  private total = 0;
  private perAccount = new Map<string, number>();
  constructor(private readonly now: () => number = Date.now) {}
  private roll() {
    const d = new Date(this.now()).toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.total = 0;
      this.perAccount.clear();
    }
  }
  /** Reserves one question, or returns why not. */
  take(account: string): string | null {
    this.roll();
    if (this.total >= AI_GLOBAL_PER_DAY) return "TaxPot's AI has answered all its questions for today. Try again tomorrow.";
    const n = this.perAccount.get(account) ?? 0;
    if (n >= AI_PER_ACCOUNT_PER_DAY) return `You've asked ${AI_PER_ACCOUNT_PER_DAY} AI questions today. Try again tomorrow.`;
    this.perAccount.set(account, n + 1);
    this.total++;
    return null;
  }
  /** Gives a question back when the call failed before an answer. */
  giveBack(account: string) {
    this.perAccount.set(account, Math.max(0, (this.perAccount.get(account) ?? 1) - 1));
    this.total = Math.max(0, this.total - 1);
  }
}

const RULES = `Nigeria Tax Act 2025, personal income tax from 1 January 2026:
- Bands on chargeable income: first ₦800,000 at 0%; next ₦2,200,000 at 15%; next ₦9,000,000 at 18%; next ₦13,000,000 at 21%; next ₦25,000,000 at 23%; above ₦50,000,000 at 25%.
- Chargeable income = total income minus eligible deductions (s.30): rent relief 20% of annual rent paid capped at ₦500,000; pension contributions (Pension Reform Act); NHIS; NHF; life insurance or deferred annuity premiums; interest on a loan for an owner-occupied home. For non-employment income, expenses wholly and exclusively incurred in earning it.
- Documents are required for every deduction. Missing records can lead to estimated assessments.
How TaxPot works: payments arrive in USD₮ on Celo; TaxPot sets aside (tax ÷ projected gross income) of each payment, converts it to cNGN (1 cNGN ≈ ₦1) via Textile FX into the user's own tax-pot wallet once it reaches $1.20, and forwards the rest. Catch-up: if the plan changes, later payments save up to 1.5× the usual share (or less, never below zero) until savings match the plan. TaxPot doesn't file returns.`;

export function systemPrompt(): string {
  return `You are TaxPot's assistant for Nigerian freelancers paid in dollars. Answer in plain English, in at most 5 short sentences, using naira amounts from the user's records when relevant. Use ONLY the rules and records given; if something isn't covered, say you don't know and suggest a tax professional. Never invent figures or rules. End with: "Estimate only, not tax advice."

${RULES}`;
}

/** The user's records as the model sees them: no addresses, no ids. */
export function recordsContext(r: PotRecords): string {
  const p = r.plan;
  const lines = p.lines.map((l) => `${l.label}: entered ₦${l.enteredNgn}, claimed ₦${l.claimedNgn}`).join("; ") || "none";
  const payments = r.payments
    .filter((x) => x.status === "done")
    .slice(0, 8)
    .map((x) => `${x.createdAt.slice(0, 10)}: received $${(Number(x.sweptUsdt) / 1e6).toFixed(2)}, set aside $${(Number(x.taxUsdt) / 1e6).toFixed(2)}`)
    .join("; ") || "none yet";
  return `User's TaxPot records (pot "${r.pot.label}"):
- Projected yearly income ₦${p.grossNgn}${p.personal ? " (combined across the person's Self-verified agents)" : ""}; deductions: ${lines}; total deductions ₦${p.deductionsNgn}; chargeable income ₦${p.chargeableNgn}; estimated 2026 tax ₦${p.annualTaxNgn}; share set aside per payment ${r.ratePct.toFixed(2)}%.
- Received so far $${r.year.receivedUsd.toFixed(2)}${r.year.receivedNgn !== null ? ` (≈ ₦${r.year.receivedNgn})` : ""}; saved ₦${r.year.savedNgn} in cNGN; tax waiting to convert $${r.year.pendingUsd.toFixed(2)}; status: ${r.track.state.replace("_", " ")}${r.track.gapNgn !== null && r.track.state !== "on_track" ? ` (gap ₦${Math.abs(r.track.gapNgn)})` : ""}.
- Latest naira rate ${r.ngnPerUsd ? `₦${r.ngnPerUsd.toFixed(2)} per $` : "not yet known"}.
- Recent payments: ${payments}.
- Invoices: ${r.invoices.length ? r.invoices.map((i) => `${i.clientName} $${i.amountUsd} ${i.status}`).join("; ") : "none"}.`;
}
