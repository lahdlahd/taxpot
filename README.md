# TaxPot

**Others tell you what to save; TaxPot saves it automatically, in naira, the moment you're paid.**

TaxPot is an agent on Celo for Nigerian freelancers paid in USD₮. Each payment to a person's TaxPot deposit address is split as it arrives:

- The estimated income-tax share is converted to cNGN on Textile FX and sent to their own tax-pot wallet.
- The rest is forwarded in USD₮ to their main wallet.
- Every step is recorded.

Built for Celo's *Agents Open for Business* hackathon (Loops House), targeting the **Stablecoin Corridors (Textile FX)** and **Self Agent ID** tracks.

> Status: **day 0 (go/no-go checks)**. The product isn't built yet. This repo currently holds the scripts that prove the risky parts work on mainnet.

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

## Requirements → evidence

Filled in as each item is proven on mainnet.

| Requirement | Track | Evidence |
| --- | --- | --- |
| Tagged Textile FX conversion on mainnet, in a listed corridor (USD₮→cNGN), used in the product flow | Corridors | _pending: day-0 swap hash_ |
| Local-stablecoin payment reaches a recipient outside the team | Corridors | _pending_ |
| ERC-8004 identity | All | _pending: agentId + registration tx_ |
| Attribution tag on every counted transaction | All | _pending: tag + decoded examples_ |
| x402 PayTo address registered on Loops House | All | _pending_ |
| Agent registered with Self Agent ID on mainnet (`GET https://agent-api.self.xyz/api/agent/info/42220/<agentId>`) | Self | _pending: agentId_ |
| At least one x402 payment through Celo's facilitator | Self | _pending: hash_ |
| Identity changes what the service does (`SelfAgentVerifier` check before serving or limiting) | Self | _pending: file and line_ |
| Demo: verified agent served, unverified turned away, two agents from one person share one tax band | Self | _pending: video timestamp_ |
| Public X post tagging @selfxyz and @Celo, with demo clip and repo | Self | _pending: link_ |

## Addresses used (Celo mainnet, chain 42220)

Copied from Textile's [address book](https://docs.textilecredit.com/protocol/address-book) and Celo's [fee-currency list](https://docs.celo.org/build/tools/contracts/fee-currencies.md):

| What | Address |
| --- | --- |
| USD₮ token | `0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e` |
| USD₮ fee currency (gas adapter) | `0x0E2A3e05bc9A16F5292A6170456A710cb89C6f72` |
| cNGN token | `0xF6829D7393dAe24509eb1E52eE8e572e2E271a4f` |
| Textile LimitOrderReactor | `0xa9AA0a64769cBed4d3B1Ceb4Df01CdE915C235b3` |

## License

MIT
