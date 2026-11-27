/** Read-only: shows the test wallet's balances and the current USD₮ gas price. */
import { formatEther, formatUnits } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { fmt, publicClient, tokenBalance, usdtGasPrice } from "../../src/lib/chain.js";
import { testPrivateKey } from "../../src/lib/config.js";

const address = privateKeyToAccount(testPrivateKey()).address;
const [celo, usdt, cngn, gasPrice, block] = await Promise.all([
  publicClient.getBalance({ address }),
  tokenBalance("USDT", address),
  tokenBalance("cNGN", address),
  usdtGasPrice(),
  publicClient.getBlockNumber(),
]);

console.log(`Wallet  ${address}  (block ${block})`);
console.log(`CELO    ${formatEther(celo)}`);
console.log(`USD₮    ${fmt("USDT", usdt)}`);
console.log(`cNGN    ${fmt("cNGN", cngn)}`);
// Measured on mainnet 27 Nov: an approve paying gas in USD₮ used ~132k gas (fee-currency overhead included).
const approxApproveCost = (gasPrice * 132_000n) / 10n ** 12n; // 18-dec gas price -> 6-dec USD₮
console.log(`USD₮ gas price ${formatUnits(gasPrice, 18)} per gas (approve ≈ ${formatUnits(approxApproveCost, 6)} USD₮)`);
