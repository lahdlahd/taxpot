/**
 * Registers TaxPot on the ERC-8004 Identity Registry (Celo mainnet) from the agent wallet.
 * Gas is paid in USD₮; the transaction carries our attribution tag. Run once.
 * Usage: npm run erc8004:register
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { encodeFunctionData, parseAbi, parseEventLogs } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { publicClient, sendPayingGasInUsdt, taggedWallet } from "../src/lib/chain.js";
import { AGENT_CARD_URL, IDENTITY_REGISTRY, agentPrivateKey, attributionTag, requireMainnetConfirmation } from "../src/lib/config.js";

const abi = parseAbi([
  "function register(string agentURI) returns (uint256 agentId)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
const OUT = "data/erc8004.json";

requireMainnetConfirmation();
if (existsSync(OUT)) {
  console.log(`Already registered (see ${OUT}). Not registering twice.`);
  process.exit(0);
}

const res = await fetch(AGENT_CARD_URL);
if (!res.ok) throw new Error(`Agent card not reachable at ${AGENT_CARD_URL} (HTTP ${res.status}). Push public/agent.json first.`);
const card = (await res.json()) as { name?: string };
console.log(`Agent card OK: ${card.name} at ${AGENT_CARD_URL}`);

const key = agentPrivateKey();
const owner = privateKeyToAccount(key).address;
const { hash } = await sendPayingGasInUsdt(taggedWallet(key, attributionTag()), {
  to: IDENTITY_REGISTRY,
  data: encodeFunctionData({ abi, functionName: "register", args: [AGENT_CARD_URL] }),
});
const receipt = await publicClient.getTransactionReceipt({ hash });
const [ev] = parseEventLogs({ abi, logs: receipt.logs, eventName: "Registered" });
if (!ev) throw new Error(`No Registered event in ${hash}`);

const out = { agentId: ev.args.agentId.toString(), owner, agentURI: ev.args.agentURI, tx: hash, registry: IDENTITY_REGISTRY, chainId: 42220 };
mkdirSync("data", { recursive: true });
writeFileSync(OUT, JSON.stringify(out, null, 2));
console.log(`Registered TaxPot as ERC-8004 agent #${out.agentId}, owner ${owner}`);
console.log(`  https://celoscan.io/tx/${hash}`);
console.log("Send this agentId to Claude so public/agent.json can list it under `registrations`.");
