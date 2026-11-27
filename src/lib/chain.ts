import { withAttribution } from "@celo/attribution-tags";
import {
  createPublicClient,
  createWalletClient,
  erc20Abi,
  formatUnits,
  hexToBigInt,
  http,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { celo } from "viem/chains";
import { RPC_URL, TOKENS, USDT_FEE_CURRENCY } from "./config.js";

export const publicClient = createPublicClient({ chain: celo, transport: http(RPC_URL) });

/**
 * A wallet client whose every transaction carries our ERC-8021 attribution tag.
 * `withAttribution` appends the tag to sendTransaction and writeContract calls,
 * including Textile's `transactions.swap.data`, which is what Textile's guidance asks for.
 */
export function taggedWallet(privateKey: Hex, tag: string) {
  const account = privateKeyToAccount(privateKey);
  return createWalletClient({ account, chain: celo, transport: http(RPC_URL) }).extend(withAttribution(tag));
}

export type TaggedWallet = ReturnType<typeof taggedWallet>;

export async function tokenBalance(token: keyof typeof TOKENS, owner: Address): Promise<bigint> {
  return publicClient.readContract({
    address: TOKENS[token].address,
    abi: erc20Abi,
    functionName: "balanceOf",
    args: [owner],
  });
}

export function fmt(token: keyof typeof TOKENS, amount: bigint): string {
  return `${formatUnits(amount, TOKENS[token].decimals)} ${token}`;
}

/** Gas price quoted for paying in USD₮ (always 18-decimal units, per Celo docs). */
export async function usdtGasPrice(): Promise<bigint> {
  const raw = await publicClient.request({
    method: "eth_gasPrice",
    params: [USDT_FEE_CURRENCY],
  } as never);
  return hexToBigInt(raw as Hex);
}

/** Number of MINED transactions from an address (the next nonce once nothing is pending). */
export async function minedNonce(address: Address): Promise<number> {
  return publicClient.getTransactionCount({ address, blockTag: "latest" });
}

/**
 * Sends a transaction that pays its gas in USD₮ and waits for it. Throws if it reverts.
 * Pass `nonce` to pin it (used by the engine so a retry can only replace, never duplicate).
 */
export async function sendPayingGasInUsdt(
  wallet: TaggedWallet,
  tx: { to: Address; data: Hex; value?: bigint; nonce?: number },
  onBroadcast?: (hash: Hex) => void,
): Promise<{ hash: Hex; blockNumber: bigint }> {
  const hash = await wallet.sendTransaction({
    to: tx.to,
    data: tx.data,
    value: tx.value ?? 0n,
    feeCurrency: USDT_FEE_CURRENCY,
    ...(tx.nonce === undefined ? {} : { nonce: tx.nonce }),
  });
  onBroadcast?.(hash);
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") {
    throw new Error(`Transaction reverted: https://celoscan.io/tx/${hash}`);
  }
  return { hash, blockNumber: receipt.blockNumber };
}
