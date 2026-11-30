import type { Address, Hex } from "viem";

/**
 * Everything the split engine needs from the chain and from Textile.
 * The real implementation is src/engine/mainnetOps.ts; tests use a fake.
 */
export interface Ops {
  depositAddress(index: number): Address;
  usdtBalance(address: Address): Promise<bigint>;
  agentAddress: Address;
  /** Latest block number. */
  blockNumber(): Promise<bigint>;
  /**
   * Proof that money moved: the hash of a mined `Transfer(from, to, amount)` of `token`
   * at or after `fromBlock`, or null. This, not nonce arithmetic, decides whether a step happened.
   */
  findTransfer(token: "USDT" | "cNGN", from: Address, to: Address, amount: bigint, fromBlock: bigint): Promise<Hex | null>;
  /** What the chain knows about a transaction we broadcast. */
  txState(hash: Hex): Promise<"mined" | "reverted" | "pending" | "unknown">;
  /** Sends `amount` USD₮ from deposit address `index` to the agent wallet; gas paid in USD₮ from the deposit. Waits; throws on revert. */
  sweep(index: number, amount: bigint, onBroadcast: (hash: Hex) => void): Promise<Hex>;
  /** Sends a token from the agent wallet (gas in USD₮). Waits; throws on revert. */
  sendFromAgent(token: "USDT" | "cNGN", to: Address, amount: bigint, onBroadcast: (hash: Hex) => void): Promise<Hex>;
  /** Textile: firm quote, approve, swap. Exact-input sellUsdt. */
  convert(sellUsdt: bigint, onQuoted: (rfqId: string, claimToken: string) => void): Promise<ConvertResult>;
  /** Looks up a conversion that was in flight when the agent stopped. */
  resumeConversion(rfqId: string, claimToken: string): Promise<ConvertResult | { status: "dead" }>;
}

export type ConvertResult =
  | { status: "filled"; rfqId: string; approveTx?: Hex; swapTx: Hex; cngnOut: bigint; ngnPerUsd: number }
  | { status: "no_quote"; reason: string; retryAfterMs?: number };
