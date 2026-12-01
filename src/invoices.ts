/**
 * Invoices: a client-facing request for payment with its OWN deposit address, linked to a pot.
 * Money paid to it is swept and split exactly like the pot's own address (same plan, same catch-up),
 * and each payment carries the invoice's client and job into the records and the report.
 */
import { randomBytes } from "node:crypto";
import { parseUnits, type Address } from "viem";
import { SWEEP_GAS_RESERVE_USDT } from "./engine/engine.js";
import type { Invoice, Pot, State, Store } from "./store.js";

export const MAX_INVOICES_PER_POT = 50;
export const MIN_INVOICE_USDT = 2_000_000n; // $2: enough to sweep after the gas reserve
export const MAX_INVOICE_USDT = 100_000_000_000n; // $100,000
/** Received within this of the amount counts as paid (sweep gas comes out of the reserve). */
export const PAID_TOLERANCE_USDT = 10_000n; // 1 cent

export class InvoiceInputError extends Error {}

export interface InvoiceInput {
  clientName: string;
  description: string;
  amount: string;
  dueDate?: string;
}

export const invoices = (s: State): Invoice[] => (s.invoices ??= []);
export const invoicesOf = (s: State, potId: string) => invoices(s).filter((i) => i.potId === potId);
export const findInvoice = (s: State, id: string) => invoices(s).find((i) => i.id === id);

export function createInvoice(store: Store, pot: Pot, input: InvoiceInput, derive: (index: number) => Address): Invoice {
  const clientName = String(input.clientName ?? "").trim();
  const description = String(input.description ?? "").trim();
  if (!clientName || clientName.length > 60) throw new InvoiceInputError("Enter the client's name (up to 60 characters).");
  if (!description || description.length > 140) throw new InvoiceInputError("Describe the job (up to 140 characters).");
  if (/[\u0000-\u001f<>]/.test(clientName + description)) throw new InvoiceInputError("Names and descriptions can't contain < > or control characters.");
  let amount: bigint;
  try {
    const raw = String(input.amount ?? "").replace(/[$,\s]/g, "");
    if (!/^\d+(\.\d{1,6})?$/.test(raw)) throw new Error();
    amount = parseUnits(raw, 6);
  } catch {
    throw new InvoiceInputError("Enter the amount in USD₮, e.g. 150 or 49.99.");
  }
  if (amount < MIN_INVOICE_USDT) throw new InvoiceInputError("Invoices start at 2 USD₮.");
  if (amount > MAX_INVOICE_USDT) throw new InvoiceInputError("That amount is too large for this test build.");
  let dueDate: string | undefined;
  if (input.dueDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || Number.isNaN(Date.parse(input.dueDate))) throw new InvoiceInputError("Due date must be a date.");
    dueDate = input.dueDate;
  }
  if (invoicesOf(store.state, pot.id).length >= MAX_INVOICES_PER_POT) throw new InvoiceInputError(`A pot can have up to ${MAX_INVOICES_PER_POT} invoices.`);

  const s = store.state;
  const index = s.nextDepositIndex;
  const depositAddress = derive(index);
  if (s.pots.some((p) => p.depositAddress === depositAddress) || invoices(s).some((i) => i.depositAddress === depositAddress)) {
    throw new Error(`Deposit index ${index} is already in use; refusing to reuse it.`);
  }
  const inv: Invoice = {
    id: `inv_${randomBytes(15).toString("base64url")}`,
    potId: pot.id,
    clientName,
    description,
    amountUsdt: amount.toString(),
    ...(dueDate ? { dueDate } : {}),
    depositIndex: index,
    depositAddress,
    createdAt: new Date().toISOString(),
  };
  invoices(s).push(inv);
  s.nextDepositIndex = index + 1;
  store.save();
  return inv;
}

export type InvoiceStatus = "unpaid" | "part_paid" | "paid" | "overpaid" | "cancelled";

/** USD₮ received by an invoice: proven sweeps plus the gas reserve left at its address after the first. */
export function invoiceReceived(s: State, inv: Invoice): bigint {
  const sweeps = s.sweeps.filter((x) => x.invoiceId === inv.id && (x.status === "swept" || x.status === "forwarding" || x.status === "done"));
  if (!sweeps.length) return 0n;
  return sweeps.reduce((sum, x) => sum + BigInt(x.sweptUsdt), 0n) + SWEEP_GAS_RESERVE_USDT;
}

export function invoiceStatus(s: State, inv: Invoice): InvoiceStatus {
  const got = invoiceReceived(s, inv);
  const want = BigInt(inv.amountUsdt);
  if (got === 0n) return inv.cancelled ? "cancelled" : "unpaid";
  if (got + PAID_TOLERANCE_USDT < want) return "part_paid";
  if (got > want + PAID_TOLERANCE_USDT) return "overpaid";
  return "paid";
}

/** Payment link wallets understand (EIP-681): transfer `amount` USD₮ on Celo to the invoice address. */
export function paymentUri(inv: Invoice, usdt: Address): string {
  return `ethereum:${usdt}@42220/transfer?address=${inv.depositAddress}&uint256=${inv.amountUsdt}`;
}
