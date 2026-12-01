/**
 * Wallet sign-in (Sign-In with Ethereum, EIP-4361). No passwords, no email, no outside service.
 *
 * 1. The page asks the wallet for its address and POSTs it to /auth/challenge.
 * 2. The server returns a SIWE message bound to this host, Celo (42220), a one-time nonce and a
 *    5-minute expiry. The wallet signs it with personal_sign: free, no transaction.
 * 3. /auth/verify checks host, chain, nonce (single use), expiry and the signature, then sets an
 *    HttpOnly session cookie: "<address>.<expiresMs>.<HMAC-SHA256>" keyed by SESSION_SECRET.
 *
 * The account IS the wallet: every pot whose main wallet is the signed-in address belongs to it,
 * so pots made earlier with only a link are claimed automatically, on any device.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { getAddress, isAddress, type Address, type Hex } from "viem";
import { createSiweMessage, generateSiweNonce, parseSiweMessage } from "viem/siwe";

export const CHALLENGE_TTL_MS = 5 * 60 * 1000;
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const SESSION_COOKIE = "tp_session";
const MAX_PENDING = 2000;

export class AuthError extends Error {}

/** Checks that `signature` over `message` was made by `address` (EOA recovery, or ERC-1271 for smart wallets). */
export type SignatureCheck = (address: Address, message: string, signature: Hex) => Promise<boolean>;

export class Auth {
  private pending = new Map<string, { address: Address; expires: number }>();

  constructor(
    private readonly secret: string,
    private readonly check: SignatureCheck,
    private readonly now: () => number = Date.now,
  ) {
    if (secret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  }

  /** A SIWE message for `address` to sign on `host`. */
  challenge(addressInput: string, host: string, scheme: "http" | "https"): string {
    if (!isAddress(addressInput, { strict: false })) throw new AuthError("That isn't a wallet address.");
    const address = getAddress(addressInput);
    this.prune();
    if (this.pending.size >= MAX_PENDING) throw new AuthError("Too many sign-in attempts right now. Try again in a few minutes.");
    const nonce = generateSiweNonce();
    const issued = new Date(this.now());
    const expires = this.now() + CHALLENGE_TTL_MS;
    this.pending.set(nonce, { address, expires });
    return createSiweMessage({
      domain: host,
      address,
      statement: "Sign in to TaxPot. This is free and sends no transaction.",
      uri: `${scheme}://${host}`,
      version: "1",
      chainId: 42220,
      nonce,
      issuedAt: issued,
      expirationTime: new Date(expires),
    });
  }

  /** Verifies a signed challenge; returns the signed-in address. Each challenge works once. */
  async login(message: string, signature: string, host: string): Promise<Address> {
    if (typeof message !== "string" || message.length > 2000) throw new AuthError("Bad sign-in message.");
    if (typeof signature !== "string" || !/^0x[0-9a-fA-F]+$/.test(signature)) throw new AuthError("Bad signature.");
    const m = parseSiweMessage(message);
    if (!m.nonce || !m.address || !m.domain) throw new AuthError("Bad sign-in message.");
    const entry = this.pending.get(m.nonce);
    this.pending.delete(m.nonce); // single use, whatever happens next
    if (!entry || entry.expires < this.now()) throw new AuthError("This sign-in request expired. Try again.");
    if (m.domain !== host) throw new AuthError("This sign-in message was made for another site.");
    if (m.chainId !== 42220) throw new AuthError("Sign-in must be for Celo.");
    if (getAddress(m.address) !== entry.address) throw new AuthError("The address doesn't match the sign-in request.");
    if (m.expirationTime && m.expirationTime.getTime() < this.now()) throw new AuthError("This sign-in request expired. Try again.");
    const ok = await this.check(entry.address, message, signature as Hex);
    if (!ok) throw new AuthError("The signature doesn't match this wallet.");
    return entry.address;
  }

  /** Session cookie value for `address`. */
  session(address: Address): string {
    const exp = this.now() + SESSION_TTL_MS;
    const body = `${address}.${exp}`;
    return `${body}.${this.mac(body)}`;
  }

  /** The signed-in address from a Cookie header, or null. */
  read(cookieHeader: string | undefined): Address | null {
    const raw = parseCookies(cookieHeader)[SESSION_COOKIE];
    if (!raw) return null;
    const parts = raw.split(".");
    if (parts.length !== 3) return null;
    const [address, exp, mac] = parts;
    const want = Buffer.from(this.mac(`${address}.${exp}`));
    const got = Buffer.from(mac);
    if (want.length !== got.length || !timingSafeEqual(want, got)) return null;
    if (!(Number(exp) > this.now()) || !isAddress(address)) return null;
    return getAddress(address);
  }

  private mac(body: string): string {
    return createHmac("sha256", this.secret).update(body).digest("base64url");
  }

  private prune() {
    const t = this.now();
    for (const [k, v] of this.pending) if (v.expires < t) this.pending.delete(k);
  }
}

export function parseCookies(header: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function sessionCookieHeader(value: string, secure: boolean): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_TTL_MS / 1000}${secure ? "; Secure" : ""}`;
}

export function clearCookieHeader(secure: boolean): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
}
