import type { Address, Hex } from "viem";

/**
 * Everything the split engine needs from the chain and from Textile.
 * The real implementation is src/engine/mainnetOps.ts; tests use a fake.
 */
export interface Ops {
  depositAddress(index: number): Address;
  usdtBalance(address: Address): Promise<bigint>;
  /** Next nonce of the deposit address / agent wallet (count of mined transactions). */
  depositNonce(index: number): Promise<number>;
  agentNonce(): Promise<number>;
  /**
   * Sends `amount` USD₮ from deposit address `index` to the agent wallet; gas paid in USD₮ from the deposit.
   * Uses exactly `nonce`, so a retry can only replace a pending transaction, never pay twice.
   */
  sweep(index: number, amount: bigint, nonce: number, onBroadcast: (hash: Hex) => void): Promise<Hex>;
  /** Sends a token from the agent wallet (gas in USD₮), with exactly `nonce`. */
  sendFromAgent(token: "USDT" | "cNGN", to: Address, amount: bigint, nonce: number, onBroadcast: (hash: Hex) => void): Promise<Hex>;
  /** Textile: firm quote, approve, swap. Exact-input sellUsdt. */
  convert(sellUsdt: bigint, onQuoted: (rfqId: string, claimToken: string) => void): Promise<ConvertResult>;
  /** Looks up a conversion that was in flight when the agent stopped. */
  resumeConversion(rfqId: string, claimToken: string): Promise<ConvertResult | { status: "dead" }>;
}

export type ConvertResult =
  | { status: "filled"; rfqId: string; approveTx?: Hex; swapTx: Hex; cngnOut: bigint; ngnPerUsd: number }
  | { status: "no_quote"; reason: string; retryAfterMs?: number };
