/**
 * TaxPot's state, kept in one JSON file (data/taxpot.json) with atomic writes.
 * Amounts are stored as decimal strings of atomic units (USD₮ and cNGN both have 6 decimals).
 */
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import type { Address, Hex } from "viem";
import type { Person } from "./people.js";
import type { Deductions } from "./tax/deductions.js";

export type SweepStatus = "detected" | "sweeping" | "swept" | "forwarding" | "done" | "failed";
export type ConversionStatus = "converting" | "converted" | "paying" | "done" | "no_quote" | "failed";

export interface Pot {
  id: string;
  label: string;
  projectedIncomeNgn: number;
  mainWallet: Address;
  taxWallet: Address;
  depositIndex: number;
  depositAddress: Address;
  /** Self Agent ID human nullifier; pots with the same key share one tax year (M3). */
  personKey: string | null;
  /** Deductions for this pot (Nigeria Tax Act 2025). Self-verified pots use the person's instead. */
  deductions?: Deductions;
  /** Tax share waiting to be converted (below the $1.20 threshold or after a no-quote). */
  pendingTaxUsdt: string;
  totals: { sweptUsdt: string; forwardedUsdt: string; taxUsdt: string; cngnSaved: string };
  createdAt: string;
}

export interface Sweep {
  id: string;
  potId: string;
  /** Set when the money came in through an invoice's own deposit address (M7). */
  invoiceId?: string;
  status: SweepStatus;
  /** USD₮ moved from the deposit address to the agent wallet. This is the base the split uses. */
  sweptUsdt: string;
  taxUsdt: string;
  forwardUsdt: string;
  /** Legacy (pre-fix) nonce bookkeeping; no longer used to decide anything. */
  sweepNonce?: number;
  /** Proven on-chain transfer hash. "resumed" only in old state files; reconciled at startup. */
  sweepTx?: Hex | "resumed";
  /** Block recorded before the sweep was first sent; proof is searched from here. */
  sweepFromBlock?: string;
  sweepSentAt?: string;
  forwardNonce?: number;
  forwardTx?: Hex | "resumed";
  forwardFromBlock?: string;
  forwardSentAt?: string;
  error?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Conversion {
  id: string;
  potId: string;
  status: ConversionStatus;
  sellUsdt: string;
  rfqId?: string;
  claimToken?: string;
  approveTx?: Hex;
  swapTx?: Hex;
  cngnOut?: string;
  ngnPerUsd?: number;
  payNonce?: number;
  /** Proven on-chain cNGN transfer to the tax pot. "resumed" only in old state files; reconciled at startup. */
  payTx?: Hex | "resumed";
  payFromBlock?: string;
  paySentAt?: string;
  retryAt?: string;
  reason?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Incoming {
  potId: string;
  txHash: Hex;
  from: Address;
  amountUsdt: string;
  blockNumber: string;
}

export interface State {
  version: 1;
  nextDepositIndex: number;
  pots: Pot[];
  sweeps: Sweep[];
  conversions: Conversion[];
  incoming: Incoming[];
  logCursor: string | null;
  /** One ledger per Self-verified human (M3). Optional so older state files still load. */
  people?: Person[];
  /** Invoices with their own deposit addresses (M7). */
  invoices?: Invoice[];
}

export interface Invoice {
  /** Long random id; the client's link is /i/<id>. */
  id: string;
  potId: string;
  clientName: string;
  description: string;
  /** Amount asked, USD₮ atomic units. */
  amountUsdt: string;
  dueDate?: string;
  depositIndex: number;
  depositAddress: Address;
  cancelled?: boolean;
  createdAt: string;
}

export function emptyState(): State {
  return { version: 1, nextDepositIndex: 0, pots: [], sweeps: [], conversions: [], incoming: [], logCursor: null };
}

/** Where the state file lives: $DATA_DIR/taxpot.json (a mounted volume when hosted), else ./data. */
export function defaultStatePath(): string {
  return join(process.env.DATA_DIR?.trim() || "data", "taxpot.json");
}

export class Store {
  state: State;
  constructor(private readonly path: string | null = defaultStatePath()) {
    this.state = path && existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as State) : emptyState();
    // A fresh host must not hand out deposit addresses already used elsewhere (e.g. pots made on a laptop).
    const floor = Number(process.env.DEPOSIT_INDEX_START ?? 0);
    if (Number.isInteger(floor) && floor > this.state.nextDepositIndex) this.state.nextDepositIndex = floor;
  }

  /** Persist now. Called after every state change that money depends on. */
  save(): void {
    if (!this.path) return;
    mkdirSync(dirname(this.path), { recursive: true });
    const tmp = `${this.path}.tmp`;
    writeFileSync(tmp, JSON.stringify(this.state, null, 2));
    renameSync(tmp, this.path);
  }

  pot(id: string): Pot {
    const p = this.state.pots.find((x) => x.id === id);
    if (!p) throw new Error(`Unknown pot ${id}`);
    return p;
  }

  newId(prefix: string): string {
    return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }
}

export const add = (a: string, b: bigint | string) => (BigInt(a) + BigInt(b)).toString();
