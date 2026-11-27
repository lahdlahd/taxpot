/**
 * Creates the 12-word phrase from which every pot's deposit address is derived, and saves it to .env.
 * Prints nothing secret. Back up DEPOSIT_MNEMONIC offline: without it, funds at deposit addresses are lost.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { english, generateMnemonic } from "viem/accounts";

const ENV = ".env";
if (!existsSync(ENV)) copyFileSync(".env.example", ENV);
const env = readFileSync(ENV, "utf8");
const current = env.match(/^DEPOSIT_MNEMONIC=(.+)$/m)?.[1]?.trim() ?? "";
if (current.split(/\s+/).length >= 12) {
  console.log("DEPOSIT_MNEMONIC already set. Not replacing it (existing pots depend on it).");
  process.exit(0);
}
const phrase = generateMnemonic(english);
const line = `DEPOSIT_MNEMONIC=${phrase}`;
writeFileSync(ENV, /^DEPOSIT_MNEMONIC=.*$/m.test(env) ? env.replace(/^DEPOSIT_MNEMONIC=.*$/m, line) : `${env.trimEnd()}\n${line}\n`);
console.log("Deposit seed phrase created and saved to .env (not shown). Back it up offline now.");
