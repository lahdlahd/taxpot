/**
 * Creates a fresh day-0 test wallet and stores its key in your local .env.
 * Prints only the address. The key never leaves your machine.
 */
import { existsSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ENV = ".env";
if (!existsSync(ENV)) copyFileSync(".env.example", ENV);

const env = readFileSync(ENV, "utf8");
const existing = env.match(/^TEST_PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m);
if (existing) {
  console.log(`A test wallet already exists: ${privateKeyToAccount(existing[1] as `0x${string}`).address}`);
  console.log("Delete TEST_PRIVATE_KEY from .env first if you really want a new one.");
  process.exit(0);
}

const key = generatePrivateKey();
const next = /^TEST_PRIVATE_KEY=.*$/m.test(env)
  ? env.replace(/^TEST_PRIVATE_KEY=.*$/m, `TEST_PRIVATE_KEY=${key}`)
  : `${env.trimEnd()}\nTEST_PRIVATE_KEY=${key}\n`;
writeFileSync(ENV, next);

const address = privateKeyToAccount(key).address;
console.log("New day-0 test wallet created (key saved to .env only):");
console.log(`  ${address}`);
console.log("\nFund it with about 2.30 USD₮ on Celo and NO CELO.");
console.log("Having no CELO is deliberate: it proves gas can be paid in USD₮.");
