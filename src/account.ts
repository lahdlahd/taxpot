/**
 * Accounts: a signed-in wallet owns every pot whose main wallet is that address.
 * Owners can change a pot's projected income and deductions. Wallets can't be changed here,
 * so a stolen session can never redirect anyone's money.
 */
import { getAddress, type Address } from "viem";
import { findPerson } from "./people.js";
import { MAX_INCOME_NGN, PotInputError } from "./pots.js";
import { DeductionInputError, parseDeductions } from "./tax/deductions.js";
import type { Pot, State, Store } from "./store.js";

export function potsOwnedBy(s: State, address: Address): Pot[] {
  const a = getAddress(address);
  return s.pots.filter((p) => p.mainWallet === a).sort((x, y) => y.createdAt.localeCompare(x.createdAt));
}

export const ownsPot = (pot: Pot, address: Address | null) => !!address && pot.mainWallet === getAddress(address);

export interface PlanEdit {
  income: string | number;
  deductions?: Record<string, unknown>;
}

/**
 * Updates a pot's plan. For a Self-verified pot, income is that agent's stream and deductions are the
 * person's (they apply to the combined income). Throws PotInputError for bad input. Catch-up in the
 * engine takes care of any difference on the next payments.
 */
export function editPlan(store: Store, pot: Pot, edit: PlanEdit): void {
  const income = Number(String(edit.income ?? "").replace(/[_,\s₦]/g, ""));
  if (!Number.isFinite(income) || income < 0 || !Number.isInteger(income) || income > MAX_INCOME_NGN) {
    throw new PotInputError("Enter your projected yearly income as a whole number of naira, e.g. 5000000.");
  }
  let deductions;
  try {
    deductions = parseDeductions(edit.deductions);
  } catch (e) {
    if (e instanceof DeductionInputError) throw new PotInputError(e.message);
    throw e;
  }
  const person = pot.personKey ? findPerson(store.state, pot.personKey) : undefined;
  const stream = person?.streams.find((x) => x.potId === pot.id);
  if (person && stream) {
    stream.incomeNgn = income;
    stream.updatedAt = new Date().toISOString();
    person.deductions = deductions;
  } else {
    pot.deductions = deductions;
  }
  pot.projectedIncomeNgn = income;
  if (!deductions) delete pot.deductions;
  store.save();
}
