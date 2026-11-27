/**
 * TaxPot agent: watches every pot's deposit address and splits each payment as it arrives.
 * Run: npm run agent   (Ctrl+C to stop; it resumes safely where it left off)
 */
import { formatUnits } from "viem";
import { Engine } from "./engine/engine.js";
import { MainnetOps } from "./engine/mainnetOps.js";
import { publicClient, tokenBalance } from "./lib/chain.js";
import { agentPrivateKey, attributionTag, depositMnemonic, requireMainnetConfirmation } from "./lib/config.js";
import { Store } from "./store.js";

const POLL_MS = Number(process.env.POLL_MS ?? 10_000);

requireMainnetConfirmation();
const store = new Store();
const ops = new MainnetOps(agentPrivateKey(), depositMnemonic(), attributionTag());
const engine = new Engine(store, ops, (m) => console.log(`${new Date().toISOString()} ${m}`));

const gas = await tokenBalance("USDT", ops.agentAddress);
console.log(`TaxPot agent ${ops.agentAddress} | tag ${attributionTag()} | block ${await publicClient.getBlockNumber()}`);
console.log(`Agent USD₮ float: ${formatUnits(gas, 6)} (pays ~0.01 USD₮ gas per payment) | pots: ${store.state.pots.length}`);
if (gas < 50_000n) console.log("WARNING: agent float below 0.05 USD₮; top it up so forwards and conversions can pay gas.");

let stopping = false;
process.on("SIGINT", () => {
  stopping = true;
  console.log("Stopping after the current step ...");
});

while (!stopping) {
  try {
    await engine.tick();
  } catch (e) {
    console.error(`tick error: ${e}`);
  }
  await new Promise((r) => setTimeout(r, POLL_MS));
}
process.exit(0);
