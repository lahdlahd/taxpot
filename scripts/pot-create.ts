/**
 * Creates a TaxPot for one person and prints their deposit address.
 * Usage:
 *   npm run pot:create -- --label "Amaka" --income 5000000 --main 0xMAIN --tax 0xTAXPOT
 * --income is projected yearly income in naira.
 */
import { getAddress, isAddress } from "viem";
import { deriveDeposit } from "../src/engine/mainnetOps.js";
import { depositMnemonic } from "../src/lib/config.js";
import { effectiveRate } from "../src/tax/nigeria2026.js";
import { Store, type Pot } from "../src/store.js";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v) throw new Error(`Missing --${name}. Usage: npm run pot:create -- --label Amaka --income 5000000 --main 0x... --tax 0x...`);
  return v;
}

const label = arg("label");
const income = Number(arg("income").replace(/[_,]/g, ""));
const main = arg("main");
const tax = arg("tax");
if (!Number.isFinite(income) || income < 0) throw new Error("--income must be a number of naira, e.g. 5000000");
if (!isAddress(main) || !isAddress(tax)) throw new Error("--main and --tax must be Celo (0x...) addresses");
if (getAddress(main) === getAddress(tax)) throw new Error("Use a separate tax-pot wallet, not the main wallet");

const store = new Store();
const index = store.state.nextDepositIndex;
const deposit = deriveDeposit(depositMnemonic(), index).address;
const pot: Pot = {
  id: store.newId("pot"),
  label,
  projectedIncomeNgn: income,
  mainWallet: getAddress(main),
  taxWallet: getAddress(tax),
  depositIndex: index,
  depositAddress: deposit,
  personKey: null,
  pendingTaxUsdt: "0",
  totals: { sweptUsdt: "0", forwardedUsdt: "0", taxUsdt: "0", cngnSaved: "0" },
  createdAt: new Date().toISOString(),
};
store.state.pots.push(pot);
store.state.nextDepositIndex = index + 1;
store.save();

console.log(`TaxPot created for ${label} (${pot.id})`);
console.log(`  Projected income: ₦${income.toLocaleString("en-NG")} → saves ${(effectiveRate(income) * 100).toFixed(1)}% of each payment`);
console.log(`  Main wallet:      ${pot.mainWallet}  (gets the rest in USD₮)`);
console.log(`  Tax-pot wallet:   ${pot.taxWallet}  (gets the tax share in cNGN)`);
console.log(`\n  DEPOSIT ADDRESS (send USD₮ on Celo here): ${deposit}`);
