/**
 * Builds what the records page shows for one pot. Pure: reads the store, touches nothing on-chain.
 */
import { formatUnits } from "viem";
import { annualTax, effectiveRate } from "../tax/nigeria2026.js";
import { findPerson, rateIncomeNgn } from "../people.js";
import type { Conversion, Pot, State, Sweep } from "../store.js";

export const usd = (atomic: string | bigint) => Number(formatUnits(BigInt(atomic), 6));

export interface PotRecords {
  pot: Pot;
  ratePct: number;
  /** Income the rate is based on: the person's combined income for Self-verified pots. */
  rateIncomeNgn: number;
  /** Set when the pot belongs to a Self-verified person: how many agents share their ledger. */
  verifiedPerson: { agents: number; streams: { agentId: string; incomeNgn: number; potId: string }[] } | null;
  payments: Sweep[];
  conversions: Conversion[];
  /** Latest naira-per-dollar rate from this pot's own conversions (null before the first one). */
  ngnPerUsd: number | null;
  year: {
    projectedIncomeNgn: number;
    projectedTaxNgn: number;
    receivedUsd: number;
    /** Received so far in naira at the latest conversion rate; null before the first conversion. */
    receivedNgn: number | null;
    /** Estimated tax on income received so far, if the year ended today. */
    taxOnReceivedNgn: number | null;
    savedNgn: number;
    pendingUsd: number;
    /** Share of the projected year's tax already saved, 0..1+ (0 when no tax is due). */
    progress: number;
  };
}

export function potRecords(state: State, potId: string): PotRecords | null {
  const pot = state.pots.find((p) => p.id === potId);
  if (!pot) return null;
  const newestFirst = <T extends { createdAt: string }>(a: T, b: T) => b.createdAt.localeCompare(a.createdAt);
  const payments = state.sweeps.filter((s) => s.potId === pot.id).sort(newestFirst);
  const conversions = state.conversions.filter((c) => c.potId === pot.id).sort(newestFirst);
  const ngnPerUsd = conversions.find((c) => c.status === "done" && c.ngnPerUsd)?.ngnPerUsd ?? null;

  const receivedUsd = usd(pot.totals.sweptUsdt);
  const receivedNgn = ngnPerUsd ? Math.round(receivedUsd * ngnPerUsd) : null;
  const savedNgn = usd(pot.totals.cngnSaved); // 1 cNGN = ₦1
  const income = rateIncomeNgn(state, pot);
  const projectedTaxNgn = annualTax(income);
  const person = pot.personKey ? findPerson(state, pot.personKey) : undefined;
  return {
    pot,
    ratePct: effectiveRate(income) * 100,
    rateIncomeNgn: income,
    verifiedPerson: person
      ? { agents: person.streams.length, streams: person.streams.map((x) => ({ agentId: x.agentId, incomeNgn: x.incomeNgn, potId: x.potId })) }
      : null,
    payments,
    conversions,
    ngnPerUsd,
    year: {
      projectedIncomeNgn: income,
      projectedTaxNgn,
      receivedUsd,
      receivedNgn,
      taxOnReceivedNgn: receivedNgn === null ? null : annualTax(receivedNgn),
      savedNgn,
      pendingUsd: usd(pot.pendingTaxUsdt),
      progress: projectedTaxNgn > 0 ? savedNgn / projectedTaxNgn : 0,
    },
  };
}
