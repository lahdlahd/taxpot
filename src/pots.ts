/**
 * Creating a pot: shared by the command line (scripts/pot-create.ts) and the setup page.
 */
import { getAddress, isAddress, type Address } from "viem";
import type { Pot, Store } from "./store.js";
import { DeductionInputError, parseDeductions, type Deductions } from "./tax/deductions.js";

export interface PotInput {
  label: string;
  income: string | number;
  main: string;
  tax: string;
  /** Optional deductions (form fields or JSON object). */
  deductions?: Record<string, unknown>;
}

/** Highest yearly income the form accepts (₦10 billion); anything above is almost certainly a typo. */
export const MAX_INCOME_NGN = 10_000_000_000;
export const MAX_LABEL = 40;

export class PotInputError extends Error {}

export interface ValidPot {
  label: string;
  income: number;
  main: Address;
  tax: Address;
  deductions?: Deductions;
}

export function validatePotInput(input: PotInput): ValidPot {
  const label = String(input.label ?? "").trim();
  if (!label) throw new PotInputError("Enter a name for this pot.");
  if (label.length > MAX_LABEL) throw new PotInputError(`Keep the name under ${MAX_LABEL} characters.`);
  if (/[\u0000-\u001f<>]/.test(label)) throw new PotInputError("The name can't contain < > or control characters.");

  const income = Number(String(input.income ?? "").replace(/[_,\s₦]/g, ""));
  if (!Number.isFinite(income) || income < 0 || !Number.isInteger(income)) {
    throw new PotInputError("Enter your projected yearly income as a whole number of naira, e.g. 5000000.");
  }
  if (income > MAX_INCOME_NGN) throw new PotInputError("That income looks too large. Enter yearly income in naira.");

  const main = String(input.main ?? "").trim();
  const tax = String(input.tax ?? "").trim();
  if (!isAddress(main, { strict: false })) throw new PotInputError("Main wallet must be a Celo address starting 0x.");
  if (!isAddress(tax, { strict: false })) throw new PotInputError("Tax-pot wallet must be a Celo address starting 0x.");
  if (getAddress(main) === getAddress(tax)) throw new PotInputError("Use a separate tax-pot wallet, not your main wallet.");
  let deductions: Deductions | undefined;
  try {
    deductions = parseDeductions(input.deductions);
  } catch (e) {
    if (e instanceof DeductionInputError) throw new PotInputError(e.message);
    throw e;
  }
  return { label, income, main: getAddress(main), tax: getAddress(tax), deductions };
}

/**
 * Validates, assigns the next deposit index, and saves. `derive` maps an index to its deposit address.
 * Throws PotInputError for bad input.
 */
export function createPot(store: Store, input: PotInput, derive: (index: number) => Address): Pot {
  const v = validatePotInput(input);
  const s = store.state;
  const index = s.nextDepositIndex;
  const deposit = derive(index);
  const clash = s.pots.find((p) => p.depositAddress === deposit || p.mainWallet === deposit || p.taxWallet === deposit);
  if (clash) throw new Error(`Deposit index ${index} is already in use by ${clash.id}; refusing to reuse it.`);
  if (s.pots.some((p) => p.depositAddress === v.main || p.depositAddress === v.tax)) {
    throw new PotInputError("That wallet is a TaxPot deposit address. Use your own wallet.");
  }
  const pot: Pot = {
    id: store.newId("pot"),
    label: v.label,
    projectedIncomeNgn: v.income,
    mainWallet: v.main,
    taxWallet: v.tax,
    depositIndex: index,
    depositAddress: deposit,
    personKey: null,
    ...(v.deductions ? { deductions: v.deductions } : {}),
    pendingTaxUsdt: "0",
    totals: { sweptUsdt: "0", forwardedUsdt: "0", taxUsdt: "0", cngnSaved: "0" },
    createdAt: new Date().toISOString(),
  };
  s.pots.push(pot);
  s.nextDepositIndex = index + 1;
  store.save();
  return pot;
}
