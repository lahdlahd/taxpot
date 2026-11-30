/**
 * The tax plan behind every split, and the "Am I on track?" status.
 *
 * A pot's plan comes from projected gross income minus deductions (Nigeria Tax Act 2025). For pots
 * owned by a Self-verified person, income and deductions are the person's, across all their agents.
 *
 * Catch-up: each payment's tax share brings total savings to the plan's rate times everything received
 * so far, so a mid-year change (higher income, removed deductions, a second agent) is made up from
 * later payments. It is capped at 1.5x the normal share, so the user always gets most of a payment, and
 * never goes below zero (if the user is ahead, TaxPot saves less until they're level; it never refunds).
 */
import { findPerson } from "./people.js";
import { estimate, type TaxEstimate } from "./tax/deductions.js";
import type { Pot, State } from "./store.js";

const PPM = 1_000_000n;
/** Most a payment's tax share may be, as a multiple of its normal share (in tenths: 15 = 1.5x). */
export const CATCH_UP_CAP_TENTHS = 15n;

export interface TaxPlan extends TaxEstimate {
  /** Rate on gross income in parts per million (what the split uses). */
  ratePpm: bigint;
  /** Pots that share this plan: the person's pots, or just this pot. */
  group: Pot[];
  /** True when income and deductions come from a Self-verified person's ledger. */
  personal: boolean;
}

export function taxPlan(s: State, pot: Pot): TaxPlan {
  const person = pot.personKey ? findPerson(s, pot.personKey) : undefined;
  const personal = !!person && person.streams.length > 0;
  const gross = personal ? person!.streams.reduce((sum, x) => sum + x.incomeNgn, 0) : pot.projectedIncomeNgn;
  const est = estimate(gross, personal ? person!.deductions : pot.deductions);
  const group = personal ? s.pots.filter((p) => p.personKey === pot.personKey) : [pot];
  return { ...est, ratePpm: BigInt(Math.floor(est.rateOnGross * Number(PPM))), group, personal };
}

/** USD₮ received (proven sweeps) and tax set aside so far across a plan's pots. */
export function groupTotals(plan: TaxPlan): { receivedUsdt: bigint; savedUsdt: bigint } {
  let receivedUsdt = 0n;
  let savedUsdt = 0n;
  for (const p of plan.group) {
    receivedUsdt += BigInt(p.totals.sweptUsdt);
    savedUsdt += BigInt(p.totals.taxUsdt);
  }
  return { receivedUsdt, savedUsdt };
}

/**
 * Tax share of a payment, with catch-up. All amounts in USD₮ atomic units.
 * Normal share = rate × payment. Target after this payment = rate × (received before + payment).
 * Share = target − saved before, clamped to [0, 1.5 × normal share].
 */
export function taxShareWithCatchUp(paymentUsdt: bigint, ratePpm: bigint, receivedBeforeUsdt: bigint, savedBeforeUsdt: bigint): bigint {
  if (paymentUsdt <= 0n || ratePpm <= 0n) return 0n;
  const normal = (paymentUsdt * ratePpm) / PPM;
  const target = ((receivedBeforeUsdt + paymentUsdt) * ratePpm) / PPM;
  const want = target - savedBeforeUsdt;
  const cap = (normal * CATCH_UP_CAP_TENTHS) / 10n;
  if (want <= 0n) return 0n;
  return want > cap ? cap : want;
}

export type TrackState = "on_track" | "behind" | "ahead" | "no_tax" | "no_payments";

export interface TrackStatus {
  state: TrackState;
  /** Tax that should be set aside for income received so far, USD₮ atomic. */
  targetUsdt: bigint;
  /** Tax actually set aside (converted or waiting to convert), USD₮ atomic. */
  savedUsdt: bigint;
  /** target − saved: positive = behind, negative = ahead. */
  gapUsdt: bigint;
}

/** Within this much of the target counts as on track: 1% of the target or $0.50, whichever is larger. */
export function trackStatus(plan: TaxPlan): TrackStatus {
  const { receivedUsdt, savedUsdt } = groupTotals(plan);
  const targetUsdt = (receivedUsdt * plan.ratePpm) / PPM;
  const gapUsdt = targetUsdt - savedUsdt;
  const tolerance = [targetUsdt / 100n, 500_000n].reduce((a, b) => (a > b ? a : b));
  let state: TrackState;
  if (plan.ratePpm === 0n && savedUsdt === 0n) state = "no_tax";
  else if (receivedUsdt === 0n) state = "no_payments";
  else if (gapUsdt > tolerance) state = "behind";
  else if (-gapUsdt > tolerance) state = "ahead";
  else state = "on_track";
  return { state, targetUsdt, savedUsdt, gapUsdt };
}
