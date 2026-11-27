import { randomBytes } from "node:crypto";
import { toHex, type Address, type Hex } from "viem";
import type { PrivateKeyAccount } from "viem/accounts";
import { CHAIN_ID, TEXTILE_API } from "./config.js";

/**
 * Minimal Textile FX RFQ v2 client.
 * Docs: https://docs.textilecredit.com/api/v2/rfq and /api/v2/authentication
 */

export interface RfqBody {
  chainId: number;
  sellToken: Address;
  buyToken: Address;
  /** Exact input, gross and fee-inclusive, in atomic units. Minimum is about $1 on mainnet. */
  sellAmount: string;
}

export interface TakerProof {
  nonce: Hex;
  issuedAt: number;
  signature: Hex;
}

export interface FirmQuote {
  rfqId: string;
  claimToken: string;
  status: string;
  reason?: string;
  retryAfterMs?: number;
  quote?: {
    takerPays: string;
    buyAmount: string;
    feeAmount?: string;
    expiresAt: string | number;
    reactor: Address;
  };
  transactions?: {
    approval?: { to: Address; data: Hex; value?: string };
    swap: { to: Address; data: Hex; value?: string };
  };
}

async function post<T>(path: string, body: unknown, headers: Record<string, string> = {}): Promise<T> {
  const res = await fetch(`${TEXTILE_API}${path}`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify(body),
    // Firm requests block while makers respond; docs advise a 75 s timeout.
    signal: AbortSignal.timeout(75_000),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Textile ${path} -> HTTP ${res.status}: ${text}`);
  return unwrap<T>(JSON.parse(text));
}

/** Textile wraps responses as { data: {...} } (seen live on 27 Nov 2026); accept both shapes. */
function unwrap<T>(json: unknown): T {
  if (json && typeof json === "object" && "data" in json && (json as { data: unknown }).data && typeof (json as { data: unknown }).data === "object") {
    return (json as { data: T }).data;
  }
  return json as T;
}

export function preview(body: RfqBody) {
  return post<{ status: string; reason?: string; [k: string]: unknown }>("/rfq/preview", body);
}

/** EIP-712 TakerControl proof. issuedAt is Unix MILLISECONDS; valid for 60 s. */
export async function signTakerProof(account: PrivateKeyAccount): Promise<TakerProof> {
  const nonce = toHex(randomBytes(32));
  const issuedAt = Date.now();
  const signature = await account.signTypedData({
    domain: { name: "Textile Taker Control", version: "1", chainId: CHAIN_ID },
    types: {
      TakerControl: [
        { name: "taker", type: "address" },
        { name: "chainId", type: "uint256" },
        { name: "nonce", type: "bytes32" },
        { name: "issuedAt", type: "uint256" },
      ],
    },
    primaryType: "TakerControl",
    message: {
      taker: account.address,
      chainId: BigInt(CHAIN_ID),
      nonce,
      issuedAt: BigInt(issuedAt),
    },
  });
  return { nonce, issuedAt, signature };
}

export function requestFirm(body: RfqBody, taker: Address, takerProof: TakerProof) {
  return post<FirmQuote>("/rfq/request", { ...body, taker, takerProof });
}

export function submitTx(rfqId: string, claimToken: string, txHash: Hex) {
  return post<unknown>(`/rfq/${rfqId}/submit`, { txHash }, { "X-Rfq-Claim": claimToken });
}

export async function status(rfqId: string, claimToken: string): Promise<Record<string, unknown>> {
  const res = await fetch(`${TEXTILE_API}/rfq/${rfqId}`, { headers: { "X-Rfq-Claim": claimToken } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Textile status -> HTTP ${res.status}: ${text}`);
  return unwrap<Record<string, unknown>>(JSON.parse(text));
}

/** expiresAt may arrive as ms, seconds or an ISO string; normalise to ms. */
export function expiresAtMs(expiresAt: string | number): number {
  if (typeof expiresAt === "number") return expiresAt < 1e12 ? expiresAt * 1000 : expiresAt;
  const n = Number(expiresAt);
  if (Number.isFinite(n)) return n < 1e12 ? n * 1000 : n;
  return Date.parse(expiresAt);
}
