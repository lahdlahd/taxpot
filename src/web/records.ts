/**
 * Builds what the records page shows for one pot. Pure: reads the store, touches nothing on-chain.
 */
import { formatUnits } from "viem";
import { annualTax } from "../tax/nigeria2026.js";
import { findPerson } from "../people.js";
import { taxPlan, trackStatus, type TaxPlan, type TrackState } from "../plan.js";
import { invoiceReceived, invoicesOf, invoiceStatus, type InvoiceStatus } from "../invoices.js";
import type { Conversion, Pot, State, Sweep } from "../store.js";

export const usd = (atomic: string | bigint) => Number(formatUnits(BigInt(atomic), 6));

export interface PotRecords {
  pot: Pot;
  ratePct: number;
  /** Income the rate is based on: the person's combined income for Self-verified pots. */
  rateIncomeNgn: number;
  /** Set when the pot belongs to a Self-verified person: how many agents share their ledger. */
  verifiedPerson: { agents: number; streams: { agentId: string; incomeNgn: number; potId: string }[] } | null;
  /** Income, deductions, chargeable income and band breakdown behind the rate. */
  plan: Omit<TaxPlan, "group" | "ratePpm"> & { pots: number };
  /** Invoices for this pot, newest first (M7). */
  invoices: { id: string; clientName: string; description: string; amountUsd: number; receivedUsd: number; status: InvoiceStatus; dueDate?: string; createdAt: string }[];
  /** "Am I on track?" across the plan's pots. */
  track: {
    state: TrackState;
    targetUsd: number;
    savedUsd: number;
    /** Positive = behind, negative = ahead. */
    gapUsd: number;
    /** Gap in naira at the latest known rate; null before any conversion has happened. */
    gapNgn: number | null;
  };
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
  const ngnPerUsd = conversions.find((c) => c.status === "done" && c.ngnPerUsd)?.ngnPerUsd ?? latestRate(state);

  const receivedUsd = usd(pot.totals.sweptUsdt);
  const receivedNgn = ngnPerUsd ? Math.round(receivedUsd * ngnPerUsd) : null;
  const plan = taxPlan(state, pot);
  const income = plan.grossNgn;
  const projectedTaxNgn = plan.annualTaxNgn;
  const status = trackStatus(plan);
  const groupPendingUsd = plan.group.reduce((sum, p) => sum + usd(p.pendingTaxUsdt), 0);
  // Saved in naira across the plan: cNGN already converted plus tax waiting to convert, at the latest rate.
  const savedNgn = plan.group.reduce((sum, p) => sum + usd(p.totals.cngnSaved), 0) + (ngnPerUsd ? groupPendingUsd * ngnPerUsd : 0);
  const person = pot.personKey ? findPerson(state, pot.personKey) : undefined;
  const { group, ratePpm: _r, ...planRest } = plan;
  return {
    pot,
    ratePct: plan.rateOnGross * 100,
    rateIncomeNgn: income,
    plan: { ...planRest, pots: group.length },
    invoices: invoicesOf(state, pot.id)
      .map((i) => ({
        id: i.id,
        clientName: i.clientName,
        description: i.description,
        amountUsd: usd(i.amountUsdt),
        receivedUsd: usd(invoiceReceived(state, i)),
        status: invoiceStatus(state, i),
        dueDate: i.dueDate,
        createdAt: i.createdAt,
      }))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    track: {
      state: status.state,
      targetUsd: usd(status.targetUsdt),
      savedUsd: usd(status.savedUsdt),
      gapUsd: Number(status.gapUsdt) / 1e6,
      gapNgn: ngnPerUsd ? Math.round((Number(status.gapUsdt) / 1e6) * ngnPerUsd) : null,
    },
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
      taxOnReceivedNgn: receivedNgn === null ? null : annualTax(Math.max(0, receivedNgn - plan.deductionsNgn)),
      savedNgn: Math.round(savedNgn),
      pendingUsd: groupPendingUsd,
      progress: projectedTaxNgn > 0 ? savedNgn / projectedTaxNgn : 0,
    },
  };
}

/** Most recent naira-per-dollar rate from any completed conversion (all pots); null if none yet. */
export function latestRate(state: State): number | null {
  const done = state.conversions.filter((c) => c.status === "done" && c.ngnPerUsd).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return done[0]?.ngnPerUsd ?? null;
}
