/**
 * Real wiring for the x402 service: Celo's hosted facilitator and the mainnet SelfAgentVerifier.
 * Needs X402_API_KEY (from x402.celo.org, set by the operator in the host's variables).
 */
import { SelfAgentVerifier } from "@selfxyz/agent-sdk";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { ExactEvmScheme } from "@x402/evm/exact/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import type { MiddlewareHandler } from "hono";
import type { Address } from "viem";
import { LIMITS } from "../people.js";
import { RPC_URL } from "../lib/config.js";
import { x402Routes, type HumanProofVerifier } from "./service.js";

export const X402_FACILITATOR = process.env.X402_FACILITATOR_URL ?? "https://api.x402.celo.org";

/** Mainnet verifier: human proof + Self provider check (defaults), up to LIMITS.agentsPerHuman agents per human. */
export function liveVerifier(): HumanProofVerifier {
  return SelfAgentVerifier.create().network("mainnet").rpc(RPC_URL).sybilLimit(LIMITS.agentsPerHuman).build();
}

/** The x402 payment middleware, or null (service answers 503) when no API key is configured. */
export function livePayment(payTo: Address): MiddlewareHandler | null {
  const key = (process.env.X402_API_KEY ?? "").trim();
  if (!key) {
    console.log("x402: X402_API_KEY not set; /x402/save-my-tax answers 503 until it is.");
    return null;
  }
  const facilitator = new HTTPFacilitatorClient({
    url: X402_FACILITATOR,
    createAuthHeaders: async () => {
      const h = { "X-API-Key": key };
      return { verify: h, settle: h, supported: h };
    },
  });
  const server = new x402ResourceServer(facilitator);
  server.register("eip155:*", new ExactEvmScheme());
  console.log(`x402: save-my-tax live, 0.01 USD₮ to ${payTo} via ${X402_FACILITATOR}`);
  return paymentMiddleware(x402Routes(payTo), server);
}
