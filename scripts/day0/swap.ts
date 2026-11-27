/**
 * Day-0 go/no-go: one real, tagged USD₮ -> cNGN conversion on Celo mainnet,
 * from a fresh wallet that holds NO CELO, so every gas fee is paid in USD₮.
 *
 * Proves three things at once:
 *   1. Textile FX firm quotes and swaps work for us (keyless, TakerControl proof).
 *   2. Gas can be paid in USD₮ from an address that has never held CELO.
 *   3. Our attribution tag lands on the approval and the swap.
 *
 * Writes an evidence file to ./evidence/ with every hash and API response.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { verifyTx } from "@celo/attribution-tags";
import { encodeFunctionData, erc20Abi, getAddress, parseUnits, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { fmt, publicClient, sendPayingGasInUsdt, taggedWallet, tokenBalance } from "../../src/lib/chain.js";
import {
  CHAIN_ID,
  TEXTILE_REACTOR,
  TOKENS,
  attributionTag,
  requireMainnetConfirmation,
  testPrivateKey,
} from "../../src/lib/config.js";
import { expiresAtMs, requestFirm, signTakerProof, status, submitTx } from "../../src/lib/textile.js";

requireMainnetConfirmation();
const tag = attributionTag();
const key = testPrivateKey();
const account = privateKeyToAccount(key);
const wallet = taggedWallet(key, tag);
const sellUsdt = process.env.DAY0_SELL_USDT ?? "2";
const sellAmount = parseUnits(sellUsdt, TOKENS.USDT.decimals);
const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), wallet: account.address, tag, sellUsdt };
const link = (h: Hex) => `https://celoscan.io/tx/${h}`;

function save(name = "day0-swap") {
  mkdirSync("evidence", { recursive: true });
  const file = `evidence/${name}-${Date.now()}.json`;
  writeFileSync(file, JSON.stringify(evidence, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2));
  console.log(`Evidence saved to ${file}`);
}

// 1. Balances
const [usdtBefore, cngnBefore, celoBefore] = await Promise.all([
  tokenBalance("USDT", account.address),
  tokenBalance("cNGN", account.address),
  publicClient.getBalance({ address: account.address }),
]);
console.log(`Wallet ${account.address}: ${fmt("USDT", usdtBefore)}, ${fmt("cNGN", cngnBefore)}, CELO wei ${celoBefore}`);
if (celoBefore > 0n) console.log("Note: this wallet holds some CELO, so the USD₮-gas test is less conclusive.");
const margin = parseUnits("0.2", 6);
if (usdtBefore < sellAmount + margin) {
  throw new Error(`Need at least ${fmt("USDT", sellAmount + margin)} (sell amount plus gas margin). Fund the wallet and retry.`);
}

// 2. Firm quote (keyless: EIP-712 TakerControl proof, valid 60 s)
const body = {
  chainId: CHAIN_ID,
  sellToken: TOKENS.USDT.address,
  buyToken: TOKENS.cNGN.address,
  sellAmount: sellAmount.toString(),
};
console.log(`Requesting a firm quote for ${sellUsdt} USD₮ -> cNGN (can take up to 75 s) ...`);
const firm = await requestFirm(body, account.address, await signTakerProof(account));
evidence.firmQuote = firm;
if (firm.status !== "quoted" || !firm.quote || !firm.transactions?.swap) {
  console.log(`NO FIRM QUOTE: status=${firm.status} reason=${firm.reason ?? "-"} retryAfterMs=${firm.retryAfterMs ?? "-"}`);
  save("day0-noquote");
  process.exit(2);
}
const { quote, transactions } = firm;
console.log(`Quoted: pay ${fmt("USDT", BigInt(quote.takerPays))}, receive ${fmt("cNGN", BigInt(quote.buyAmount))}`);
if (getAddress(quote.reactor) !== getAddress(TEXTILE_REACTOR)) {
  throw new Error(`Quote names reactor ${quote.reactor}, not the address-book reactor ${TEXTILE_REACTOR}. Stopping.`);
}
const deadline = expiresAtMs(quote.expiresAt);

// 3. Approve takerPays to the reactor (gas in USD₮, tagged)
const takerPays = BigInt(quote.takerPays);
const allowance = await publicClient.readContract({
  address: TOKENS.USDT.address,
  abi: erc20Abi,
  functionName: "allowance",
  args: [account.address, TEXTILE_REACTOR],
});
let approvalBlock = await publicClient.getBlockNumber();
if (allowance < takerPays) {
  console.log("Approving USD₮ to the Textile reactor (gas paid in USD₮) ...");
  const approval = await sendPayingGasInUsdt(wallet, {
    to: TOKENS.USDT.address,
    data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [TEXTILE_REACTOR, takerPays] }),
  });
  approvalBlock = approval.blockNumber;
  evidence.approvalTx = approval.hash;
  console.log(`  approval ${link(approval.hash)}`);
} else {
  console.log("Existing allowance covers takerPays; skipping approval.");
}

// 4. The swap must not share a block with the approval.
while ((await publicClient.getBlockNumber()) <= approvalBlock) await new Promise((r) => setTimeout(r, 1000));
if (Date.now() > deadline) {
  console.log("Quote expired before the swap could be sent. Re-run to get a new quote.");
  save("day0-expired");
  process.exit(3);
}

// 5. Broadcast transactions.swap (gas in USD₮; withAttribution appends our tag to the calldata)
console.log("Sending the swap ...");
const swap = await sendPayingGasInUsdt(wallet, {
  to: transactions.swap.to,
  data: transactions.swap.data,
  value: BigInt(transactions.swap.value ?? "0"),
});
evidence.swapTx = swap.hash;
console.log(`  swap ${link(swap.hash)}`);

// 6. Report the hash and wait for Textile to mark it filled
await submitTx(firm.rfqId, firm.claimToken, swap.hash).catch((e) => console.log(`(submit report failed, settlement still reconciles on-chain): ${e}`));
let final: Record<string, unknown> = {};
for (let i = 0; i < 40; i++) {
  final = await status(firm.rfqId, firm.claimToken);
  if (["filled", "failed", "expired", "no_quote"].includes(String(final.status))) break;
  await new Promise((r) => setTimeout(r, 3000));
}
evidence.textileStatus = final;
console.log(`Textile status: ${final.status}`);

// 7. Results and tag check
const [usdtAfter, cngnAfter] = await Promise.all([tokenBalance("USDT", account.address), tokenBalance("cNGN", account.address)]);
evidence.balances = { usdtBefore, usdtAfter, cngnBefore, cngnAfter };
const tags = {
  approval: evidence.approvalTx ? await verifyTx({ client: publicClient, hash: evidence.approvalTx as Hex }) : "skipped",
  swap: await verifyTx({ client: publicClient, hash: swap.hash }),
};
evidence.attribution = tags;
console.log(`USD₮ ${fmt("USDT", usdtBefore)} -> ${fmt("USDT", usdtAfter)} (includes gas paid in USD₮)`);
console.log(`cNGN ${fmt("cNGN", cngnBefore)} -> ${fmt("cNGN", cngnAfter)}`);
console.log(`Attribution on swap: ${JSON.stringify(tags.swap)}`);
save();

const pass = final.status === "filled" && cngnAfter > cngnBefore && JSON.stringify(tags.swap ?? "").includes(tag);
console.log(pass ? "\nGO: real tagged conversion done, gas paid in USD₮." : "\nCHECK: something above did not pass. Send me the evidence file.");
process.exitCode = pass ? 0 : 1;
