/**
 * Deductions under the Nigeria Tax Act 2025, section 30 (effective 1 January 2026).
 * Chargeable income = total income − eligible deductions; the 2026 bands then apply to chargeable income.
 *
 * - Rent relief: 20% of annual rent paid, capped at ₦500,000.
 * - Pension (Pension Reform Act), NHIS, NHF, life insurance / deferred annuity premiums,
 *   interest on a loan for an owner-occupied home: deductible as paid.
 * - Non-employment income: expenses wholly and exclusively incurred in earning it (data, laptop, software, tools).
 *
 * The law requires documents for every deduction. TaxPot estimates; it doesn't verify or file anything.
 */
import { annualTax, BANDS_2026, type Band } from "./nigeria2026.js";

export interface Deductions {
  /** Annual rent actually paid (the relief is 20% of this, capped). */
  rentPaidNgn?: number;
  pensionNgn?: number;
  nhisNgn?: number;
  nhfNgn?: number;
  lifeInsuranceNgn?: number;
  homeLoanInterestNgn?: number;
  workExpensesNgn?: number;
}

export const RENT_RELIEF_RATE = 0.2;
export const RENT_RELIEF_CAP_NGN = 500_000;
/** Largest amount accepted for any one deduction field (₦1 billion); guards against typos. */
export const MAX_DEDUCTION_NGN = 1_000_000_000;

export const DEDUCTION_FIELDS: readonly { key: keyof Deductions; label: string; hint: string }[] = [
  { key: "rentPaidNgn", label: "Rent paid this year", hint: "You get 20% of it as relief, up to ₦500,000" },
  { key: "pensionNgn", label: "Pension contributions", hint: "Under the Pension Reform Act" },
  { key: "nhisNgn", label: "Health insurance (NHIS)", hint: "National Health Insurance contributions" },
  { key: "nhfNgn", label: "National Housing Fund (NHF)", hint: "NHF contributions" },
  { key: "lifeInsuranceNgn", label: "Life insurance or annuity premiums", hint: "Premiums paid this year" },
  { key: "homeLoanInterestNgn", label: "Interest on a home loan", hint: "For a home you live in" },
  { key: "workExpensesNgn", label: "Work expenses", hint: "Costs wholly for earning this income: data, laptop, software, tools" },
];

export interface DeductionLine {
  key: keyof Deductions;
  label: string;
  /** What the user entered. */
  enteredNgn: number;
  /** What is actually deducted (rent: 20%, capped). */
  claimedNgn: number;
}

const clean = (v: unknown) => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n > 0 ? Math.min(Math.round(n), MAX_DEDUCTION_NGN) : 0;
};

export const rentRelief = (rentPaidNgn: number) => Math.min(clean(rentPaidNgn) * RENT_RELIEF_RATE, RENT_RELIEF_CAP_NGN);

export function deductionLines(d: Deductions | undefined): DeductionLine[] {
  return DEDUCTION_FIELDS.map(({ key, label }) => {
    const enteredNgn = clean(d?.[key]);
    const claimedNgn = key === "rentPaidNgn" ? Math.round(rentRelief(enteredNgn)) : enteredNgn;
    return { key, label, enteredNgn, claimedNgn };
  }).filter((l) => l.enteredNgn > 0);
}

export interface BandSlice {
  fromNgn: number;
  /** Infinity for the top band. */
  toNgn: number;
  rate: number;
  taxedNgn: number;
  taxNgn: number;
}

/** Band-by-band breakdown of tax on a chargeable income. */
export function bandBreakdown(chargeableNgn: number, bands: readonly Band[] = BANDS_2026): BandSlice[] {
  let from = 0;
  let remaining = Math.max(0, chargeableNgn);
  return bands.map((b) => {
    const taxed = Math.min(remaining, b.width);
    remaining -= taxed;
    const slice = { fromNgn: from, toNgn: from + b.width, rate: b.rate, taxedNgn: taxed, taxNgn: Math.round(taxed * b.rate) };
    from += b.width;
    return slice;
  });
}

export interface TaxEstimate {
  grossNgn: number;
  lines: DeductionLine[];
  deductionsNgn: number;
  chargeableNgn: number;
  annualTaxNgn: number;
  /** Tax as a share of GROSS income: the share of each payment to save. */
  rateOnGross: number;
  bands: BandSlice[];
}

export function estimate(grossNgn: number, d?: Deductions): TaxEstimate {
  const gross = clean(grossNgn);
  const lines = deductionLines(d);
  const deductionsNgn = lines.reduce((s, l) => s + l.claimedNgn, 0);
  const chargeableNgn = Math.max(0, gross - deductionsNgn);
  const annualTaxNgn = annualTax(chargeableNgn);
  return {
    grossNgn: gross,
    lines,
    deductionsNgn,
    chargeableNgn,
    annualTaxNgn,
    rateOnGross: gross > 0 ? annualTaxNgn / gross : 0,
    bands: bandBreakdown(chargeableNgn),
  };
}

/** Parses deductions from form or JSON input. Returns undefined when nothing was entered. Throws on bad values. */
export function parseDeductions(input: Record<string, unknown> | undefined): Deductions | undefined {
  if (!input) return undefined;
  const out: Deductions = {};
  for (const { key, label } of DEDUCTION_FIELDS) {
    const raw = input[key];
    if (raw === undefined || raw === null || String(raw).trim() === "") continue;
    const n = Number(String(raw).replace(/[_,\s₦]/g, ""));
    if (!Number.isFinite(n) || n < 0 || !Number.isInteger(n)) throw new DeductionInputError(`${label}: enter a whole number of naira.`);
    if (n > MAX_DEDUCTION_NGN) throw new DeductionInputError(`${label}: that amount looks too large.`);
    if (n > 0) out[key] = n;
  }
  return Object.keys(out).length ? out : undefined;
}

export class DeductionInputError extends Error {}
