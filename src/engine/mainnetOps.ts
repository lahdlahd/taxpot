/**
 * Real implementation of the engine's Ops on Celo mainnet.
 * Every transaction pays gas in USD₮ and carries our ERC-8021 attribution tag.
 */
import {
  decodeEventLog,
  encodeFunctionData,
  erc20Abi,
  getAddress,
  parseAbiItem,
  type Address,
  type Hex,
} from "viem";
import { mnemonicToAccount, privateKeyToAccount, type HDAccount } from "viem/accounts";
import { publicClient, sendPayingGasInUsdt, taggedWallet, tokenBalance, type TaggedWallet } from "../lib/chain.js";
import { CHAIN_ID, TEXTILE_REACTOR, TOKENS } from "../lib/config.js";
import { expiresAtMs, requestFirm, signTakerProof, status, submitTx } from "../lib/textile.js";
import type { ConvertResult, Ops } from "./ops.js";

const TRANSFER = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 value)");

export function deriveDeposit(mnemonic: string, index: number): HDAccount {
  return mnemonicToAccount(mnemonic, { addressIndex: index });
}

export class MainnetOps implements Ops {
  private readonly agent;
  private readonly agentWallet: TaggedWallet;
  private readonly depositWallets = new Map<number, TaggedWallet>();

  constructor(
    agentKey: Hex,
    private readonly mnemonic: string,
    private readonly tag: string,
  ) {
    this.agent = privateKeyToAccount(agentKey);
    this.agentWallet = taggedWallet(agentKey, tag);
  }

  get agentAddress(): Address {
    return this.agent.address;
  }

  depositAddress(index: number): Address {
    return deriveDeposit(this.mnemonic, index).address;
  }

  private depositWallet(index: number): TaggedWallet {
    let w = this.depositWallets.get(index);
    if (!w) {
      const key = deriveDeposit(this.mnemonic, index).getHdKey().privateKey;
      if (!key) throw new Error(`No private key for deposit index ${index}`);
      w = taggedWallet(`0x${Buffer.from(key).toString("hex")}` as Hex, this.tag);
      this.depositWallets.set(index, w);
    }
    return w;
  }

  usdtBalance(address: Address) {
    return tokenBalance("USDT", address);
  }

  blockNumber() {
    return publicClient.getBlockNumber();
  }

  async findTransfer(token: "USDT" | "cNGN", from: Address, to: Address, amount: bigint, fromBlock: bigint): Promise<Hex | null> {
    const latest = await publicClient.getBlockNumber();
    for (let start = fromBlock; start <= latest; start += 5000n) {
      const end = start + 4999n > latest ? latest : start + 4999n;
      const logs = await publicClient.getLogs({ address: TOKENS[token].address, event: TRANSFER, args: { from, to }, fromBlock: start, toBlock: end });
      const hit = logs.find((l) => l.args.value === amount);
      if (hit) return hit.transactionHash;
    }
    return null;
  }

  async txState(hash: Hex): Promise<"mined" | "reverted" | "pending" | "unknown"> {
    try {
      const r = await publicClient.getTransactionReceipt({ hash });
      return r.status === "success" ? "mined" : "reverted";
    } catch {
      try {
        await publicClient.getTransaction({ hash });
        return "pending";
      } catch {
        return "unknown";
      }
    }
  }

  async sweep(index: number, amount: bigint, onBroadcast: (h: Hex) => void): Promise<Hex> {
    const { hash } = await sendPayingGasInUsdt(
      this.depositWallet(index),
      {
        to: TOKENS.USDT.address,
        data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [this.agent.address, amount] }),
      },
      onBroadcast,
    );
    return hash;
  }

  async sendFromAgent(token: "USDT" | "cNGN", to: Address, amount: bigint, onBroadcast: (h: Hex) => void): Promise<Hex> {
    const { hash } = await sendPayingGasInUsdt(
      this.agentWallet,
      {
        to: TOKENS[token].address,
        data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to, amount] }),
      },
      onBroadcast,
    );
    return hash;
  }

  async convert(sellUsdt: bigint, onQuoted: (rfqId: string, claimToken: string) => void): Promise<ConvertResult> {
    const firm = await requestFirm(
      { chainId: CHAIN_ID, sellToken: TOKENS.USDT.address, buyToken: TOKENS.cNGN.address, sellAmount: sellUsdt.toString() },
      this.agent.address,
      await signTakerProof(this.agent),
    );
    if (firm.status !== "quoted" || !firm.quote || !firm.transactions?.swap) {
      return { status: "no_quote", reason: firm.reason ?? firm.status, retryAfterMs: firm.retryAfterMs };
    }
    onQuoted(firm.rfqId, firm.claimToken);
    const { quote, transactions } = firm;
    if (getAddress(quote.reactor) !== getAddress(TEXTILE_REACTOR)) {
      throw new Error(`Unexpected reactor ${quote.reactor}`);
    }
    const deadline = expiresAtMs(quote.expiresAt);
    const takerPays = BigInt(quote.takerPays);

    let approveTx: Hex | undefined;
    let approvalBlock = await publicClient.getBlockNumber();
    const allowance = await publicClient.readContract({
      address: TOKENS.USDT.address,
      abi: erc20Abi,
      functionName: "allowance",
      args: [this.agent.address, TEXTILE_REACTOR],
    });
    if (allowance < takerPays) {
      const r = await sendPayingGasInUsdt(this.agentWallet, {
        to: TOKENS.USDT.address,
        data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [TEXTILE_REACTOR, takerPays] }),
      });
      approveTx = r.hash;
      approvalBlock = r.blockNumber;
    }
    while ((await publicClient.getBlockNumber()) <= approvalBlock) await new Promise((r) => setTimeout(r, 1000));
    if (Date.now() > deadline) return { status: "no_quote", reason: "quote expired before swap" };

    const swap = await sendPayingGasInUsdt(this.agentWallet, {
      to: transactions.swap.to,
      data: transactions.swap.data,
      value: BigInt(transactions.swap.value ?? "0"),
    });
    await submitTx(firm.rfqId, firm.claimToken, swap.hash).catch(() => undefined); // optional; settlement reconciles on-chain
    const cngnOut = await this.cngnReceived(swap.hash);
    return {
      status: "filled",
      rfqId: firm.rfqId,
      approveTx,
      swapTx: swap.hash,
      cngnOut,
      ngnPerUsd: Number(cngnOut) / Number(sellUsdt),
    };
  }

  async resumeConversion(rfqId: string, claimToken: string): Promise<ConvertResult | { status: "dead" }> {
    const s = await status(rfqId, claimToken);
    const st = String(s.status);
    if (st === "filled") {
      const swapTx = (s.txHash ?? s.transactionHash) as Hex | undefined;
      const cngnOut = swapTx ? await this.cngnReceived(swapTx) : BigInt(String(s.buyAmount ?? "0"));
      const sell = BigInt(String(s.sellAmount ?? "1"));
      return { status: "filled", rfqId, swapTx: swapTx ?? ("0x" as Hex), cngnOut, ngnPerUsd: Number(cngnOut) / Number(sell) };
    }
    if (st === "expired" || st === "failed" || st === "no_quote") return { status: "dead" };
    // soliciting / quoted / submitted: not settled yet. Throwing keeps it "converting" for the next tick.
    throw new Error(`RFQ ${rfqId} still ${st}`);
  }

  /** cNGN that a transaction delivered to the agent wallet, read from its Transfer logs. */
  private async cngnReceived(hash: Hex): Promise<bigint> {
    const receipt = await publicClient.getTransactionReceipt({ hash });
    let total = 0n;
    for (const log of receipt.logs) {
      if (getAddress(log.address) !== getAddress(TOKENS.cNGN.address)) continue;
      try {
        const ev = decodeEventLog({ abi: erc20Abi, data: log.data, topics: log.topics });
        if (ev.eventName === "Transfer" && getAddress(ev.args.to) === getAddress(this.agent.address)) total += ev.args.value;
      } catch {
        /* not a Transfer */
      }
    }
    return total;
  }
}
