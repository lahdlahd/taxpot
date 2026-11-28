/**
 * "Save my tax", sold to agents over x402 on Celo.
 *
 *   POST /x402/save-my-tax   body: {"label","income","main","tax"}   price: 0.01 USD₮
 *
 * Order of checks (each one stops the request before the next):
 *   1. Self Agent ID: the request must be signed by an agent with a valid human proof
 *      (SelfAgentVerifier, raw body). Unverified agents get 403 and are never asked to pay.
 *   2. Input and per-person limits (shared by all agents of one human): 400 / 409 / 429, still unpaid.
 *   3. x402 payment through Celo's facilitator (402 until paid).
 *   4. The pot is created or updated on the person's ledger and its deposit address returned.
 */
import { Hono, type MiddlewareHandler } from "hono";
import { getAddress, type Address } from "viem";
import { LimitError, LIMITS, precheck, saveMyTax, type VerifiedCaller } from "../people.js";
import { PotInputError, type PotInput } from "../pots.js";
import type { Store } from "../store.js";
import { TOKENS } from "../lib/config.js";
import { effectiveRate } from "../tax/nigeria2026.js";
import { rateIncomeNgn } from "../people.js";

export const SAVE_MY_TAX_PATH = "/x402/save-my-tax";
/** $0.01 in USD₮ atomic units (6 decimals). */
export const PRICE_USDT_ATOMIC = "10000";

/** The subset of SelfAgentVerifier this service uses (lets tests use a fake). */
export interface HumanProofVerifier {
  verify(params: {
    signature: string;
    timestamp: string;
    method: string;
    url: string;
    body?: string;
    keytype?: string;
    agentKey?: string;
  }): Promise<{ valid: boolean; error?: string; agentAddress: string; agentId: bigint; nullifier: bigint; agentCount: bigint }>;
}

export interface X402Deps {
  store: Store;
  derive: (index: number) => Address;
  verifier: HumanProofVerifier;
  /** The x402 payment middleware, or null when X402_API_KEY isn't configured. */
  payment: MiddlewareHandler | null;
  now?: () => number;
}

type Vars = { caller: VerifiedCaller; input: PotInput };

/** Route config for @x402/hono: exact USD₮ amount, never the "$0.01" shorthand (that means USDC on Celo). */
export function x402Routes(payTo: Address) {
  return {
    [`POST ${SAVE_MY_TAX_PATH}`]: {
      accepts: [
        {
          scheme: "exact",
          network: "eip155:42220" as const,
          payTo: getAddress(payTo),
          price: { amount: PRICE_USDT_ATOMIC, asset: getAddress(TOKENS.USDT.address), extra: { name: "Tether USD", version: "1" } },
        },
      ],
      description: "TaxPot save-my-tax: a deposit address that saves the payee's Nigerian income tax in cNGN as they are paid",
      mimeType: "application/json",
    },
  };
}

export function createX402App(deps: X402Deps): Hono<{ Variables: Vars }> {
  const now = deps.now ?? Date.now;
  const app = new Hono<{ Variables: Vars }>();

  // 1 + 2: human proof, then input and limits. Runs before the payment middleware.
  app.use(SAVE_MY_TAX_PATH, async (c, next) => {
    if (c.req.method !== "POST") return c.json({ error: "Use POST" }, 405);
    if (!deps.payment) return c.json({ error: "x402 is not configured on this host yet" }, 503);
    const signature = c.req.header("x-self-agent-signature");
    const timestamp = c.req.header("x-self-agent-timestamp");
    if (!signature || !timestamp) {
      return c.json({ error: "Self Agent ID required: sign this request with a verified agent (x-self-agent-* headers)." }, 403);
    }
    const raw = await c.req.text(); // the exact bytes the agent signed
    const url = new URL(c.req.url);
    let result;
    try {
      result = await deps.verifier.verify({
        signature,
        timestamp,
        method: c.req.method,
        url: url.pathname + url.search,
        body: raw,
        keytype: c.req.header("x-self-agent-keytype"),
        agentKey: c.req.header("x-self-agent-key"),
      });
    } catch (e) {
      console.error(`self verify error: ${e}`);
      return c.json({ error: "Couldn't check the human proof right now. Try again." }, 503);
    }
    if (!result.valid) return c.json({ error: `Self Agent ID check failed: ${result.error ?? "not verified"}` }, 403);

    let body: Partial<PotInput>;
    try {
      body = JSON.parse(raw);
    } catch {
      return c.json({ error: 'Body must be JSON: {"label","income","main","tax"}' }, 400);
    }
    const input: PotInput = { label: body.label ?? "", income: body.income ?? "", main: body.main ?? "", tax: body.tax ?? "" };
    const caller: VerifiedCaller = { nullifier: result.nullifier, agentAddress: result.agentAddress, agentId: result.agentId };
    try {
      precheck(deps.store.state, caller, input, now());
    } catch (e) {
      if (e instanceof PotInputError) return c.json({ error: e.message }, 400);
      if (e instanceof LimitError) return c.json({ error: e.message }, e.code);
      throw e;
    }
    c.set("caller", caller);
    c.set("input", input);
    await next();
  });

  // 3: payment.
  app.use(SAVE_MY_TAX_PATH, async (c, next) => (deps.payment ? deps.payment(c, next) : next()));

  // 4: serve.
  app.post(SAVE_MY_TAX_PATH, (c) => {
    const { pot, person, created } = saveMyTax(deps.store, c.get("caller"), c.get("input"), deps.derive, now());
    const income = rateIncomeNgn(deps.store.state, pot);
    return c.json(
      {
        potId: pot.id,
        created,
        depositAddress: pot.depositAddress,
        mainWallet: pot.mainWallet,
        taxWallet: pot.taxWallet,
        records: `/pot/${pot.id}`,
        person: {
          agents: person.streams.length,
          combinedIncomeNgn: income,
          ratePct: Number((effectiveRate(income) * 100).toFixed(2)),
          callsLast24h: person.calls.length,
          limits: LIMITS,
        },
      },
      created ? 201 : 200,
    );
  });

  app.notFound((c) => c.json({ error: "Not found" }, 404));
  return app;
}
