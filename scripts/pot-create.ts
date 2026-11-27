/**
 * Creates a TaxPot for one person and prints their deposit address.
 * Usage:
 *   npm run pot:create -- --label Amaka --income 5000000 --main 0xMAIN --tax 0xTAXPOT
 * --income is projected yearly income in naira.
 */
import { deriveDeposit } from "../src/engine/mainnetOps.js";
import { depositMnemonic } from "../src/lib/config.js";
import { createPot } from "../src/pots.js";
import { effectiveRate } from "../src/tax/nigeria2026.js";
import { Store } from "../src/store.js";

function arg(name: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : undefined;
  if (!v) throw new Error(`Missing --${name}. Usage: npm run pot:create -- --label Amaka --income 5000000 --main 0x... --tax 0x...`);
  return v;
}

const mnemonic = depositMnemonic();
const store = new Store();
const pot = createPot(
  store,
  { label: arg("label"), income: arg("income"), main: arg("main"), tax: arg("tax") },
  (i) => deriveDeposit(mnemonic, i).address,
);

console.log(`TaxPot created for ${pot.label} (${pot.id})`);
console.log(`  Projected income: ₦${pot.projectedIncomeNgn.toLocaleString("en-NG")} → saves ${(effectiveRate(pot.projectedIncomeNgn) * 100).toFixed(1)}% of each payment`);
console.log(`  Main wallet:      ${pot.mainWallet}  (gets the rest in USD₮)`);
console.log(`  Tax-pot wallet:   ${pot.taxWallet}  (gets the tax share in cNGN)`);
console.log(`\n  DEPOSIT ADDRESS (send USD₮ on Celo here): ${pot.depositAddress}`);
