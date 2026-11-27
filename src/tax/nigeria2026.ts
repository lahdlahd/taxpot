/**
 * Nigeria Tax Act 2025: personal income tax bands, effective 1 January 2026.
 * Source: PwC Worldwide Tax Summaries, Nigeria, "Taxes on personal income" (reviewed 29 May 2026):
 * https://taxsummaries.pwc.com/nigeria/individual/taxes-on-personal-income
 *
 * TaxPot gives estimates, not tax advice. Reliefs (rent relief, pension, NHF) are not applied.
 * All naira amounts are whole naira; USD₮ amounts are 6-decimal atomic units (bigint).
 */

export interface Band {
  /** Width of the band in naira; Infinity for the top band. */
  width: number;
  /** Rate as a fraction, e.g. 0.15. */
  rate: number;
}

export const BANDS_2026: readonly Band[] = [
  { width: 800_000, rate: 0 },
  { width: 2_200_000, rate: 0.15 },
  { width: 9_000_000, rate: 0.18 },
  { width: 13_000_000, rate: 0.21 },
  { width: 25_000_000, rate: 0.23 },
  { width: Infinity, rate: 0.25 },
];

/** Annual tax on a yearly income in naira, applying each band in turn. */
export function annualTax(incomeNgn: number, bands: readonly Band[] = BANDS_2026): number {
  if (!Number.isFinite(incomeNgn) || incomeNgn <= 0) return 0;
  let remaining = incomeNgn;
  let tax = 0;
  for (const band of bands) {
    if (remaining <= 0) break;
    const slice = Math.min(remaining, band.width);
    tax += slice * band.rate;
    remaining -= slice;
  }
  return Math.round(tax);
}

/** Effective rate = annual tax / income. 0 for incomes inside the tax-free band. */
export function effectiveRate(projectedIncomeNgn: number): number {
  if (!Number.isFinite(projectedIncomeNgn) || projectedIncomeNgn <= 0) return 0;
  return annualTax(projectedIncomeNgn) / projectedIncomeNgn;
}

/** Marginal rate: the rate on the next naira earned at this income. */
export function marginalRate(incomeNgn: number, bands: readonly Band[] = BANDS_2026): number {
  let floor = 0;
  for (const band of bands) {
    if (incomeNgn < floor + band.width) return band.rate;
    floor += band.width;
  }
  return bands[bands.length - 1].rate;
}

const RATE_SCALE = 1_000_000n; // rates are applied in parts-per-million so bigint maths stays exact

/**
 * Tax share of one payment, in USD₮ atomic units, using the effective rate on projected yearly income.
 * Rounded down, so TaxPot never takes more than the estimate.
 */
export function taxShareOfPayment(paymentUsdt: bigint, projectedIncomeNgn: number): bigint {
  if (paymentUsdt <= 0n) return 0n;
  const ppm = BigInt(Math.floor(effectiveRate(projectedIncomeNgn) * Number(RATE_SCALE)));
  return (paymentUsdt * ppm) / RATE_SCALE;
}

/** Convert only when the pending tax balance reaches this (Textile's minimum is about $1). */
export const CONVERT_THRESHOLD_USDT = 1_200_000n; // 1.20 USD₮

export interface SplitResult {
  /** USD₮ forwarded to the user's main wallet now. */
  forwardUsdt: bigint;
  /** Tax share from this payment. */
  taxShareUsdt: bigint;
  /** Pending tax after this payment (carried over plus this share). */
  pendingTaxUsdt: bigint;
  /** True when pending tax is large enough to convert to cNGN now. */
  convertNow: boolean;
}

/** Splits one payment, carrying small tax amounts over until they reach the threshold. */
export function splitPayment(paymentUsdt: bigint, projectedIncomeNgn: number, carriedTaxUsdt = 0n): SplitResult {
  const taxShareUsdt = taxShareOfPayment(paymentUsdt, projectedIncomeNgn);
  const pendingTaxUsdt = carriedTaxUsdt + taxShareUsdt;
  return {
    forwardUsdt: paymentUsdt - taxShareUsdt,
    taxShareUsdt,
    pendingTaxUsdt,
    convertNow: pendingTaxUsdt >= CONVERT_THRESHOLD_USDT,
  };
}

/** Year summary for one person: estimated tax on income so far vs naira already saved. */
export function yearSummary(incomeSoFarNgn: number, savedNgn: number) {
  const estimatedTaxSoFar = annualTax(incomeSoFarNgn);
  return {
    incomeSoFarNgn,
    estimatedTaxSoFar,
    savedNgn,
    gapNgn: estimatedTaxSoFar - savedNgn,
  };
}
