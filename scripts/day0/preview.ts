/** Read-only Textile price check for USD₮ -> cNGN. Needs no wallet or key. */
import { parseUnits } from "viem";
import { CHAIN_ID, TOKENS } from "../../src/lib/config.js";
import { preview } from "../../src/lib/textile.js";

const amount = process.argv[2] ?? process.env.DAY0_SELL_USDT ?? "2";
const body = {
  chainId: CHAIN_ID,
  sellToken: TOKENS.USDT.address,
  buyToken: TOKENS.cNGN.address,
  sellAmount: parseUnits(amount, TOKENS.USDT.decimals).toString(),
};

console.log(`Previewing ${amount} USD₮ -> cNGN on Celo ...`);
const res = await preview(body);
console.log(JSON.stringify(res, null, 2));
if (res.status !== "preview") {
  console.log(`\nNO QUOTE (${res.reason ?? "no reason given"}). Note the time and try again later.`);
  process.exitCode = 2;
} else {
  const buy = Number(res.buyAmount) / 10 ** TOKENS.cNGN.decimals;
  console.log(`\nPASS: ${amount} USD₮ -> ${buy.toLocaleString("en-NG")} cNGN (≈ ₦${(buy / Number(amount)).toFixed(2)} per $).`);
}
