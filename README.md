# TaxPot

**Others tell you what to save; TaxPot saves it automatically, in naira, the moment you're paid.**

TaxPot is an agent on Celo for Nigerian freelancers paid in USD₮. Each payment to a person's TaxPot deposit address is split as it arrives:

- The estimated income-tax share is converted to cNGN on Textile FX and sent to their own tax-pot wallet.
- The rest is forwarded in USD₮ to their main wallet.
- Every step is recorded.

Built for Celo's *Agents Open for Business* hackathon (Loops House), targeting the **Stablecoin Corridors (Textile FX)** and **Self Agent ID** tracks.

> Status: **day 0 passed (27 Nov 2026).** A real tagged USD₮ → cNGN conversion ran on mainnet from the agent wallet, with every gas fee paid in USD₮ (no CELO). The product itself isn't built yet.

TaxPot gives estimates, not tax advice. In this version, funds pass through an agent-controlled deposit address for a few seconds while they are split.

## Day 0: go/no-go

You need Node 20+ and about 2.30 USD₮ on Celo in the **agent wallet**, with **no CELO** (that proves gas can be paid in USD₮). Loops House ties the score to one agent wallet, so day 0 tests exactly that wallet. Set `DAY0_WALLET=test` to use a throwaway wallet instead.

**Set up the Loops House team first.** Joining a team changes the attribution tag, and transactions sent with the old tag are never credited.

```bash
npm install
npm run agent:wallet     # creates the agent wallet; key goes to .env only; prints the address
npm run day0:preview     # read-only Textile price for 2 USD₮ -> cNGN (no key needed)
#  -> fund the agent wallet with ~2.30 USD₮ on Celo (no CELO)
npm run day0:check       # balances + USD₮ gas price
#  -> put the TEAM tag in .env (ATTRIBUTION_TAG=celo_...), then set CONFIRM_MAINNET=yes
npm run day0:swap        # real tagged swap, gas paid in USD₮; writes ./evidence/*.json
npm run day0:verify-tag -- 0xHASH   # decode the attribution on any transaction
```

`day0:swap` passes only if all of these hold:

- Textile marks the quote `filled`.
- cNGN arrives in the wallet.
- The swap carries our attribution tag.
- No CELO was used for gas.

## Running TaxPot (M1)

Every pot has its own deposit address. When USD₮ arrives there, the agent:

1. moves it to the agent wallet, paying gas in USD₮ from the deposit and keeping 0.02 USD₮ there for gas;
2. sends the user's share onward in USD₮ to their main wallet;
3. once the pot's pending tax reaches $1.20, converts it to cNGN on Textile FX and pays it into their tax-pot wallet.

Every step is tagged with `celo_64f0d24acbf8` and pays gas in USD₮. Each step saves the sender's nonce first, so a restart resumes without ever paying twice. Gas for steps 2 and 3 (about 0.01 USD₮ per payment) comes from the agent's own float.

```bash
npm run agent:seed                     # once: deposit seed phrase into .env (back it up offline)
npm run erc8004:register               # once: TaxPot's ERC-8004 identity, from the agent wallet
npm run pot:create -- --label "Amaka" --income 5000000 --main 0xMAIN --tax 0xTAXPOT
npm run agent                          # leave running; Ctrl+C stops safely
npm run pot:list                       # totals, pending tax and every transaction link
```

State lives in `data/taxpot.json` (gitignored). The engine is tested against a fake chain in `src/engine/engine.test.ts`, which covers normal flow, carry-over, no quote, and crashes after each broadcast.

## Requirements → evidence

Filled in as each item is proven on mainnet.

| Requirement | Track | Evidence |
| --- | --- | --- |
| Tagged Textile FX conversion on mainnet, in a listed corridor (USD₮→cNGN), used in the product flow | Corridors | Day-0 test (not product flow yet): approval [0xe067…3a99](https://celoscan.io/tx/0xe067005a4e40eb9bab3d0633afb8597a7d4070dba13d22316d94a3658d773a99), swap [0x271d…bcf6](https://celoscan.io/tx/0x271d712b8793d3b35bb51917d07ada56f1cec202003baa9e633707a08229bcf6): 2 USD₮ → 2,877.13616 cNGN, Textile status `filled`, tag `celo_64f0d24acbf8`, gas paid in USD₮ (CIP-64) |
| Local-stablecoin payment reaches a recipient outside the team | Corridors | _pending_ |
| ERC-8004 identity | All | Agent **#10160** on the Identity Registry `0x8004…a432`, owned by the agent wallet; registration [0x54f6…a1f9](https://celoscan.io/tx/0x54f6be41888041abdedc3f7cc4337c5bac76dee2549e7f93b654b0e7f2a7a1f9) (tagged, gas in USD₮); card [`public/agent.json`](public/agent.json) lists it under `registrations` |
| Attribution tag on every counted transaction | All | Tag `celo_64f0d24acbf8`, added by `withAttribution` in `src/lib/chain.ts`; both day-0 transactions decode to it |
| x402 PayTo address registered on Loops House | All | _pending_ |
| Agent registered with Self Agent ID on mainnet | Self | agentId **230**: [agent-api.self.xyz/api/agent/info/42220/230](https://agent-api.self.xyz/api/agent/info/42220/230) shows `isVerified: true`, passport strength, proof fresh until 2027-11-27; owned by the agent wallet |
| At least one x402 payment through Celo's facilitator | Self | _pending: hash_ |
| Identity changes what the service does (`SelfAgentVerifier` check before serving or limiting) | Self | _pending: file and line_ |
| Demo: verified agent served, unverified turned away, two agents from one person share one tax band | Self | _pending: video timestamp_ |
| Public X post tagging @selfxyz and @Celo, with demo clip and repo | Self | _pending: link_ |

## Addresses used (Celo mainnet, chain 42220)

TaxPot agent wallet (Loops House entry, ERC-8004 owner, x402 PayTo): `0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7`


Copied from Textile's [address book](https://docs.textilecredit.com/protocol/address-book) and Celo's [fee-currency list](https://docs.celo.org/build/tools/contracts/fee-currencies.md):

| What | Address |
| --- | --- |
| USD₮ token | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |
| USD₮ fee currency (gas adapter) | `0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72` |
| cNGN token | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| Textile LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |

## License

MIT
