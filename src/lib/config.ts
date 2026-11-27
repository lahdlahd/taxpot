import "dotenv/config";
import type { Address, Hex } from "viem";

/**
 * Celo mainnet addresses. Every value here was copied from an official page:
 * - Textile address book: https://docs.textilecredit.com/protocol/address-book
 * - Celo fee currencies:  https://docs.celo.org/build/tools/contracts/fee-currencies.md
 */
export const CHAIN_ID = 42220;

export const TOKENS = {
  USDT: { address: "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e" as Address, decimals: 6 },
  cNGN: { address: "0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f" as Address, decimals: 6 },
} as const;

/** USD₮ is paid as gas through an adapter: this is the `feeCurrency` value, NOT the token address. */
export const USDT_FEE_CURRENCY = "0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72" as Address;

/** Textile settlement contract that pulls the sell token during a swap. */
export const TEXTILE_REACTOR = "0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3" as Address;

/** ERC-8004 Identity Registry on Celo mainnet (https://docs.celo.org/build-on-celo/build-with-ai/8004). */
export const IDENTITY_REGISTRY = "0x8004A169FB4a3325136EB29fA0ceB6D2e539a432" as Address;

/** Public URL of TaxPot's ERC-8004 registration file (served from the public repo). */
export const AGENT_CARD_URL =
  process.env.AGENT_CARD_URL ?? "https://raw.githubusercontent.com/lahdlahd/taxpot/main/public/agent.json";

function requireKey(name: string, hint: string): Hex {
  const key = (process.env[name] ?? "").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) throw new Error(`${name} is missing. Run \`${hint}\` first.`);
  return key as Hex;
}

/** The agent wallet: Loops House entry, ERC-8004 owner, Textile taker, payer of both payouts. */
export const agentPrivateKey = () => requireKey("AGENT_PRIVATE_KEY", "npm run agent:wallet");

/** BIP-39 phrase from which every pot's deposit address is derived. */
export function depositMnemonic(): string {
  const m = (process.env.DEPOSIT_MNEMONIC ?? "").trim();
  if (m.split(/\s+/).length < 12) throw new Error("DEPOSIT_MNEMONIC is missing. Run `npm run agent:seed` first.");
  return m;
}

export const TEXTILE_API = process.env.TEXTILE_API ?? "https://api.textilecredit.com/v2";

export const RPC_URL = process.env.RPC_URL ?? "https://forno.celo.org";

/** Validates the tag format the attribution SDK accepts (lowercase a-z, 0-9, underscore). */
export function attributionTag(): string {
  const tag = (process.env.ATTRIBUTION_TAG ?? "").trim();
  if (!/^[a-z0-9_]{1,32}$/.test(tag)) {
    throw new Error(
      "ATTRIBUTION_TAG is missing or malformed. Register on Loops House, copy your tag (like celo_ab12cd34) into .env, then retry.",
    );
  }
  return tag;
}

/**
 * Key used by the day-0 scripts. DAY0_WALLET=agent (default) uses the agent wallet, because
 * Loops House ties the score to ONE agent wallet; DAY0_WALLET=test uses a throwaway test wallet.
 */
export function testPrivateKey(): Hex {
  const which = (process.env.DAY0_WALLET ?? "agent").trim().toLowerCase();
  const name = which === "test" ? "TEST_PRIVATE_KEY" : "AGENT_PRIVATE_KEY";
  const key = (process.env[name] ?? "").trim();
  if (!/^0x[0-9a-fA-F]{64}$/.test(key)) {
    const hint = name === "AGENT_PRIVATE_KEY" ? "npm run agent:wallet" : "npm run day0:wallet";
    throw new Error(`${name} is missing. Run \`${hint}\` first (or set DAY0_WALLET).`);
  }
  return key as Hex;
}

export function requireMainnetConfirmation(): void {
  if ((process.env.CONFIRM_MAINNET ?? "").trim().toLowerCase() !== "yes") {
    throw new Error("Refusing to send a real transaction. Set CONFIRM_MAINNET=yes in .env when you are ready.");
  }
}
