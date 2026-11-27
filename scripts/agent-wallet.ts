/**
 * Creates TaxPot's AGENT wallet and stores its key in your local .env (AGENT_PRIVATE_KEY).
 * This one address is used for: the Loops House entry ("agent wallet"), the ERC-8004 registration,
 * and the x402 PayTo address that receives "save my tax" fees.
 * It is separate from the day-0 test wallet and from users' deposit addresses.
 * Prints only the address. The key never leaves your machine.
 */
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const ENV = ".env";
if (!existsSync(ENV)) copyFileSync(".env.example", ENV);
const env = readFileSync(ENV, "utf8");

const existing = env.match(/^AGENT_PRIVATE_KEY=(0x[0-9a-fA-F]{64})\s*$/m);
if (existing) {
  console.log(`Agent wallet already exists: ${privateKeyToAccount(existing[1] as `0x${string}`).address}`);
  process.exit(0);
}

const key = generatePrivateKey();
const next = /^AGENT_PRIVATE_KEY=.*$/m.test(env)
  ? env.replace(/^AGENT_PRIVATE_KEY=.*$/m, `AGENT_PRIVATE_KEY=${key}`)
  : `${env.trimEnd()}\nAGENT_PRIVATE_KEY=${key}\n`;
writeFileSync(ENV, next);

console.log("TaxPot agent wallet created (key saved to .env only):");
console.log(`  ${privateKeyToAccount(key).address}`);
console.log("\nUse this address on Loops House as the agent wallet AND the x402 PayTo address.");
console.log("Back up AGENT_PRIVATE_KEY somewhere safe offline: ERC-8004 registration will come from it.");
