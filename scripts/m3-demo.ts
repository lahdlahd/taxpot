/**
 * M3 demo: TaxPot's paid "save my tax" service, gated by Self Agent ID, on Celo mainnet.
 * Runs on the operator's laptop. Agent keys are read from local files and never printed.
 *
 *   npm run m3:demo -- --key-a .self/agent-a.key --key-b .self/agent-b.key --main 0xMAIN --tax 0xTAXPOT
 *
 * 1. An unverified agent asks for the service and is turned away (403) without paying.
 * 2. Self agent A (₦3m stream) pays $0.01 over x402 and gets a deposit address. Rate: 11%.
 * 3. Self agent B, same human, ₦3m stream, pays $0.01. Both pots move to 14.5% (₦6m combined).
 */
import { readFileSync } from "node:fs";
import { SelfAgent } from "@selfxyz/agent-sdk";
import { ExactEvmScheme } from "@x402/evm/exact/client";
import { decodePaymentResponseHeader, wrapFetchWithPayment, x402Client } from "@x402/fetch";
import { formatUnits, getAddress, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { tokenBalance } from "../src/lib/chain.js";
import { RPC_URL } from "../src/lib/config.js";

function arg(name: string, fallback?: string): string {
  const i = process.argv.indexOf(`--${name}`);
  const v = i >= 0 ? process.argv[i + 1] : fallback;
  if (!v) throw new Error(`Missing --${name}`);
  return v;
}
const BASE = arg("url", "https://taxpot-production.up.railway.app").replace(/\/$/, "");
const URL_ = `${BASE}/x402/save-my-tax`;
const main = getAddress(arg("main"));
const tax = getAddress(arg("tax"));
const incomeA = Number(arg("income-a", "3000000"));
const incomeB = Number(arg("income-b", "3000000"));

function readKey(path: string): Hex {
  const k = readFileSync(path, "utf8").trim();
  const hex = (k.startsWith("0x") ? k : `0x${k}`) as Hex;
  if (!/^0x[0-9a-fA-F]{64}$/.test(hex)) throw new Error(`${path} doesn't hold a private key`);
  return hex;
}

/** fetch that signs every request (including x402's paid retry) as the given Self agent and pays with the same key. */
function agentClient(key: Hex) {
  const agent = new SelfAgent({ privateKey: key, network: "mainnet" });
  const signed = async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const body = req.method === "GET" ? undefined : await req.text();
    return agent.fetch(req.url, { method: req.method, headers: Object.fromEntries(req.headers), body });
  };
  const client = new x402Client();
  client.register("eip155:*", new ExactEvmScheme(privateKeyToAccount(key), { rpcUrl: RPC_URL }));
  return { agent, pay: wrapFetchWithPayment(signed as typeof fetch, client) };
}

async function step(title: string, key: Hex, income: number) {
  const { agent, pay } = agentClient(key);
  console.log(`\n${title}\n  agent ${agent.address}`);
  const body = JSON.stringify({ label: `Self agent ${agent.address.slice(0, 6)}`, income, main, tax });
  const res = await pay(URL_, { method: "POST", headers: { "content-type": "application/json" }, body });
  const text = await res.text();
  console.log(`  HTTP ${res.status}`);
  const header = res.headers.get("payment-response") ?? res.headers.get("x-payment-response");
  if (header) {
    const settled = decodePaymentResponseHeader(header) as { success?: boolean; transaction?: string; payer?: string };
    console.log(`  x402 payment: ${settled.success ? "settled" : "NOT settled"} | payer ${settled.payer}`);
    if (settled.transaction) console.log(`  x402 tx: https://celoscan.io/tx/${settled.transaction}`);
  }
  try {
    const j = JSON.parse(text);
    if (j.error) console.log(`  error: ${j.error}`);
    if (j.depositAddress) {
      console.log(`  deposit address: ${j.depositAddress}`);
      console.log(`  person: ${j.person.agents} agent(s), combined ₦${j.person.combinedIncomeNgn.toLocaleString("en-NG")} → ${j.person.ratePct}% of each payment`);
      console.log(`  records: ${BASE}${j.records}`);
    }
  } catch {
    console.log(`  ${text.slice(0, 300)}`);
  }
  return res.status;
}

const keyA = readKey(arg("key-a", ".self/agent-a.key"));
const keyB = readKey(arg("key-b", ".self/agent-b.key"));
for (const [n, k] of [["A", keyA], ["B", keyB]] as const) {
  const a = privateKeyToAccount(k).address;
  const bal = await tokenBalance("USDT", a);
  console.log(`Agent ${n} ${a}: ${formatUnits(bal, 6)} USD₮${bal < 10_000n ? "  <-- needs at least 0.01 USD₮ to pay" : ""}`);
}

const s1 = await step("1) Unverified agent (fresh key, no Self proof): should be turned away, no payment", generatePrivateKey(), incomeA);
const s2 = await step(`2) Self agent A, ₦${incomeA.toLocaleString("en-NG")} income stream: pays $0.01, gets a pot`, keyA, incomeA);
const s3 = await step(`3) Self agent B, same human, ₦${incomeB.toLocaleString("en-NG")}: pays $0.01, shares A's ledger`, keyB, incomeB);
console.log(`\nResult: unverified ${s1 === 403 ? "refused ✓" : `got ${s1} ✗`} | agent A ${[200, 201].includes(s2) ? "served ✓" : `got ${s2} ✗`} | agent B ${[200, 201].includes(s3) ? "served ✓" : `got ${s3} ✗`}`);
