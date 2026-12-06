# TaxPot

**Others tell you what to save; TaxPot saves it automatically, in naira, the moment you're paid.**

TaxPot is an agent on Celo for Nigerian freelancers paid in USD₮. Each payment to a person's TaxPot deposit address is split as it arrives:

- The estimated income-tax share is converted to cNGN on Textile FX and sent to their own tax-pot wallet.
- The rest is forwarded in USD₮ to their main wallet.
- Every step is recorded.

Built for Celo's *Agents Open for Business* hackathon (Loops House), targeting the **Stablecoin Corridors (Textile FX)** and **Self Agent ID** tracks.

## Try it (2 minutes, no wallet needed for the first two)

**Demo video (1:50):** [YouTube](https://youtu.be/j64FJHy_mXc) · [on X](https://x.com/_joelad/status/2129657384050085950). The Self Agent ID demo is at 1:15–1:29.

1. **[Landing page](https://taxpot-production.up.railway.app):** what TaxPot does, in one screen.
2. **[Tax calculator](https://taxpot-production.up.railway.app/calculator?income=5000000&rentPaidNgn=1500000&pensionNgn=400000):** the 2026 tax band by band, after rent relief and pension.
3. **[A real records page](https://taxpot-production.up.railway.app/pot/pot_mx3nve4v3lei)** (an outside tester's pot): the on-track card, every payment split, and a Celoscan proof for each step.
4. **[Open the app](https://taxpot-production.up.railway.app/dashboard)** and connect a Celo wallet (MetaMask or Zerion; on a phone, use the wallet app's browser). The sidebar has one page per feature: Dashboard, My pots, Payments, Invoices, Deductions, Ask TaxPot, Tax report, Tax calculator and Help.

> Status: **M3 passed (28 Nov 2026).** The paid "save my tax" service is live: Self-verified agents pay 0.01 USD₮ over x402, unverified agents are turned away unpaid, and two agents from one passport share one tax band. See *Requirements → evidence*.
>
> Status: **M2 passed (28 Nov 2026).** TaxPot runs 24/7 at **https://taxpot-production.up.railway.app**. A pot created on the hosted setup page received 10.03 USD₮ and the hosted agent handled the whole loop with no laptop involved: 8.62862 USD₮ forwarded to the main wallet, 1.38138 USD₮ (13.8%) converted on Textile FX, and **1,992.595777 cNGN** paid into the tax-pot wallet (≈ ₦1,442.47 per $). All five transactions carry tag `celo_64f0d24acbf8` and paid gas in USD₮ (≈ 0.0092 USD₮ total). Team test, not counted as traction.

| Step (M2, hosted) | Transaction |
| --- | --- |
| Deposit → agent wallet | [0x187e…0b3a](https://celoscan.io/tx/0x187e40858a5e21466d26a7933e654717cc9f7fe4f3203bd08073f53b9b7c0b3a) |
| Forward 8.62862 USD₮ → main wallet | [0x8e05…8077](https://celoscan.io/tx/0x8e056c1ac5542eb5112a8a9be2594897a80e6dea80cd0d7aa67371bf3fce8077) |
| Approve USD₮ for Textile | [0x6eb1…3e52](https://celoscan.io/tx/0x6eb183bbe87eada56d6406e3921b59717a534fee4d53a1861d2720b71f993e52) |
| Textile swap 1.38138 USD₮ → 1,992.595777 cNGN | [0x9768…c68a](https://celoscan.io/tx/0x976865404045ad19ae86ae4de69c1469053ef184759ff06e262fb99b0b89c68a) |
| Pay 1,992.595777 cNGN → tax-pot wallet | [0x02c6…c300](https://celoscan.io/tx/0x02c6e1275fc91107335728b7074d29812cc3b15590262c592dfdc2c1f98ac300) |

**M1 (27 Nov, laptop):** the first full loop. 10.20 USD₮ in; 8.775160 USD₮ forwarded; 1.404840 USD₮ → **2,024.316705 cNGN** to the tax pot.

| Step (M1, laptop) | Transaction |
| --- | --- |
| Deposit → agent wallet | [0x8f5f…c302](https://celoscan.io/tx/0x8f5f80fde585b0f8506c4be090c96c48ba9b7c84aae4f553b25999a087fdc302) |
| Forward 8.775160 USD₮ → main wallet | [0x66f2…ec7f](https://celoscan.io/tx/0x66f2e5a01642326766f3bda8688fa67b7098ff34a79ac5d130c2894946d3ec7f) |
| Textile swap 1.404840 USD₮ → 2,024.316705 cNGN | [0x8b30…856a](https://celoscan.io/tx/0x8b309f85d003d12a1a133df5cef96ba11c3866f2efe9533d1649411ab7b0856a) |
| Pay 2,024.316705 cNGN → tax-pot wallet | [0x4afe…4ad1](https://celoscan.io/tx/0x4afe58854258ea5ea0dd3976bef0c8850c7f8ee0666d96063b6f99bed7604ad1) |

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

## Running TaxPot

Every pot has its own deposit address. When USD₮ arrives there, the agent:

1. moves it to the agent wallet, paying gas in USD₮ from the deposit and keeping 0.02 USD₮ there for gas;
2. sends the user's share onward in USD₮ to their main wallet;
3. once the pot's pending tax reaches $1.20, converts it to cNGN on Textile FX and pays it into their tax-pot wallet.

Every step is tagged with `celo_64f0d24acbf8` and pays gas in USD₮. A step only counts as done once its transfer is proven on-chain, so a restart resumes without ever paying twice (see *Reliability*). Gas for steps 2 and 3 (about 0.01 USD₮ per payment) comes from the agent's own float.

```bash
npm run agent:seed                     # once: deposit seed phrase into .env (back it up offline)
npm run erc8004:register               # once: TaxPot's ERC-8004 identity, from the agent wallet
npm run pot:create -- --label "Amaka" --income 5000000 --main 0xMAIN --tax 0xTAXPOT
npm run agent                          # agent + web pages on http://localhost:3000; Ctrl+C stops safely
npm run pot:list                       # totals, pending tax and every transaction link
```

State lives in `data/taxpot.json` (gitignored; `$DATA_DIR/taxpot.json` when `DATA_DIR` is set). The engine is tested against a fake chain in `src/engine/engine.test.ts`, which covers normal flow, carry-over, no quote, and crashes after each broadcast.

## Web app and pages

The same process serves the web app ([`src/web/`](src/web), Node's `http` module, server-rendered). Pages work without JavaScript; small scripts served from the site itself add copy and share buttons, toasts, the phone menu and the live rate preview (`script-src 'self'`).

- **Design system** ([`src/web/ui.ts`](src/web/ui.ts)): ink, green for money to your wallet and "on track", gold for tax saved, Inter served locally, line icons, short addresses with copy and QR buttons, a "View on Celoscan" link next to every on-chain figure. Text contrast meets WCAG AA.
- **Phones and desktop:** checked at 375, 390 and 1280 px. On phones the sidebar becomes a drawer plus a bottom bar (Home, Payments, Invoices, Ask), tables become stacked cards, and tap targets are at least 44 px.

| Route | What it does |
| --- | --- |
| `GET /` | Landing page: how it works, features, on-chain proof |
| `GET /new` | Create a pot: income, main wallet vs tax-pot wallet, optional deductions → deposit address |
| `GET /calculator` | Free 2026 tax calculator, band by band |
| `GET /signin` | Connect wallet (Sign-In with Ethereum) |
| `GET /dashboard` | The app: on-track card, totals, quick actions, recent payments |
| `GET /dashboard/pots`, `/payments`, `/invoices`, `/deductions`, `/ask`, `/report`, `/help` | One page per feature (signed in; Help is public) |
| `GET /pot/:id` | Public, read-only records for one pot, with Celoscan proof links |
| `GET /i/:id` | The client's invoice page: amount, QR code, address, live status |
| `POST /api/pots`, `GET /api/pots/:id` | The same as JSON, for other agents |
| `GET /api/estimate` | Read-only tax estimate (powers the live preview on Deductions) |
| `GET /health`, `GET /agent.json` | Agent status; ERC-8004 registration card |

Limits: 5 new pots per IP per hour and 300 pots per host (`CREATES_PER_HOUR`, `MAX_POTS`). Pages carry the not-tax-advice and custody notices. Preview the UI locally with sample data: `npx tsx scripts/ui-preview.ts 4310`.

### Deploy on Railway

`railway.json` sets the start command (`npm start`), the `/health` check and restart-always.

1. New project → **Deploy from GitHub repo** → `lahdlahd/taxpot`.
2. Add a **volume** to the service, mounted at `/data`.
3. Set these variables yourself in Railway (never commit them): `AGENT_PRIVATE_KEY`, `DEPOSIT_MNEMONIC`, `ATTRIBUTION_TAG`, `CONFIRM_MAINNET=yes`, `DATA_DIR=/data`, `DEPOSIT_INDEX_START=100`.
4. **Settings → Networking → Generate domain.**
5. Stop any local `npm run agent` first. Two copies of the agent must never run at once.

`DEPOSIT_INDEX_START` keeps the host from reusing deposit addresses already handed out by a local run. Pots created locally stay in the local state file; the hosted agent doesn't watch them.

## "Save my tax" for agents: x402 + Self Agent ID (M3)

`POST /x402/save-my-tax` sells TaxPot to other agents for **0.01 USD₮** over x402, settled by Celo's facilitator (`api.x402.celo.org`) to the agent wallet. Body: `{"label","income","main","tax"}`. It answers with the person's deposit address, records link and rate.

Checks run in this order, and each stops the request before the next:

1. **Human proof.** The request must be signed by a [Self Agent ID](https://docs.self.xyz/agent-id) agent with a valid passport proof (`SelfAgentVerifier`, mainnet, exact raw body). Unverified agents get **403 and are never asked to pay**.
2. **Input and per-person limits.** The verifier returns the human's nullifier, which is the same for every agent that person registers. Limits are counted per human, so all their agents share them: 3 agents (`sybilLimit(3)`), 3 income streams, 20 calls per 24 hours. Refusals (400/409/429) happen before payment.
3. **Payment.** x402 `exact` scheme, priced in USD₮ units (`10000`), never the `$0.01` shorthand (which means USDC on Celo).
4. **One tax year per person.** The agent's income stream is added to the person's ledger. Every pot that person owns is taxed on their **combined** projected income, so the ₦800,000 tax-free band is used once per human, not once per agent. Example: agent A declares ₦3m → 11%. Agent B, same passport, declares ₦3m → both pots move to 14.5% (₦6m).

Run the demo from a laptop with two Self agents registered from one passport (keys exported with `self-agent register export … --out-key`):

```bash
npm run m3:demo -- --key-a .self/agent-a.key --key-b .self/agent-b.key --main 0xMAIN --tax 0xTAXPOT
```

The host needs `X402_API_KEY` (from x402.celo.org). Without it the route answers 503 and the rest of TaxPot runs normally.

## Ask TaxPot (M8)

**Ask TaxPot** has its own page in the app, with suggested questions, and a box on every records page ([`src/ask.ts`](src/ask.ts)). It answers from the pot's own records and the 2026 rules, so its numbers always match the records page and the report:
- "How much tax have I saved this year?" covers totals, progress against the year's estimate, and the on-track status.
- "Why was tax taken from my last payment?" gives that payment's split, the plan's working (income − deductions → chargeable → tax → rate), any catch-up, and a Celoscan proof link.
- "How much would I owe if the year ended today?" works out tax on income received so far, after deductions, against what's been saved.
- "Can I claim my rent (of ₦2.5m)?" gives the rule under NTA 2025 s.30, what's already claimed, and, when an amount is given, the new chargeable income, tax and rate.

Answers are labelled "Estimates only, not tax advice".

**Ask the AI (paid over x402, through buy): built, paid live once, switched off.** For questions outside the built-in answers, [`src/ai.ts`](src/ai.ts) buys one chat completion from Cencori through [buy](https://usebuy.ai), Celo's agent marketplace. It costs **$0.01**, paid from the agent wallet over x402 (v1 and v2) in USD₮ only, capped at 2 cents. Only signed-in owners can use it, by pressing a button. It's limited to 10 questions per account per day, and the model never sees keys or wallet addresses. The live check paid buy on mainnet ([0x3822…b7c3](https://celoscan.io/tx/0x382238b080a109da1696b186789e2571a7daeafeddffbfbaf6bf025b1e7ab7c3), 0.01 USD₮, agent → buy). The service then failed: as of 3 Dec 2026, buy's gateway accepts only the model `maximo-atlas-1.3`, which the provider has retired. Every call would pay and get an error, so the feature stays off (`AI_ENABLED` unset). When buy updates the listing, set `AI_ENABLED=yes` and `BUY_CHAT_MODEL`; no code change is needed.

## Invoice links and the year-end report (M7)

- **Invoices** ([`src/invoices.ts`](src/invoices.ts)). A signed-in owner creates an invoice on a pot: client, job, amount in USD₮ and an optional due date. It gets a long random link `/i/<id>` and **its own deposit address**, so a payment can only ever match its invoice. The client's page shows the amount, a QR code (EIP-681, so most Celo wallets fill in the amount) and the address. Payments are swept from the invoice address and split with the pot's plan and catch-up, exactly like the pot's own address. Status is unpaid, part-paid, paid or overpaid, from what actually arrived. Records and the report show the client and job next to each payment. Unpaid invoices can be cancelled.
- **Year-end report** ([`src/report.ts`](src/report.ts)). From the **Tax report** page, download PDF or CSV for one pot or all of them. It covers every payment (date, client, job, received, tax set aside, share, to you), every conversion to cNGN (USD₮ sold, cNGN, naira rate) and the plan (income, each deduction entered and claimed, chargeable income, estimated tax), with a Celoscan link on each line. It's labelled "Tax savings record. Not a tax filing, not tax advice." CSV cells are protected against spreadsheet formulas.

## Wallet sign-in and "My pots" (M6)

- **Sign in with the wallet that receives your payments** (Sign-In with Ethereum, [`src/auth.ts`](src/auth.ts)). The server issues a message bound to this site and Celo, with a one-time code that expires in 5 minutes. The wallet signs it with `personal_sign`: free, no transaction. The signature is checked with the chain, so smart-contract wallets work too, and a signed HttpOnly cookie keeps the user signed in for 30 days. No passwords, no email, no outside service.
- **The account is the wallet.** Every pot whose main wallet is the signed-in address shows under **My pots** ([`src/account.ts`](src/account.ts)), so pots made earlier with only a link are claimed automatically, on any device.
- **Owners update income and deductions** on the **Deductions** page, which previews the new rate as they type. The rate and the on-track status update on save, and catch-up handles the difference. Wallets can't be changed there, so a stolen session can't redirect money.
- Records links stay public and read-only, for an accountant or judges.
- Pages allow only TaxPot's own script (`script-src 'self'`), session POSTs check the request's origin, and cookies are `SameSite=Lax`.

## Deductions, "Am I on track?" and the tax calculator (M5)

- **Deductions (Nigeria Tax Act 2025, s.30)** in [`src/tax/deductions.ts`](src/tax/deductions.ts) cover rent relief (20% of rent paid, capped at ₦500,000), pension, NHIS, NHF, life insurance or annuity premiums, interest on a home loan, and work expenses for non-salary income. Chargeable income is income minus deductions, and the 2026 bands apply to that. The share saved from each payment is tax ÷ gross income.
- **One plan per pot or per person** in [`src/plan.ts`](src/plan.ts). Self-verified pots use the person's combined income and deductions.
- **Catch-up.** Each payment's tax share brings total savings to *rate × everything received so far*. If the plan rises mid-year (higher income, fewer deductions, a second agent), later payments make up the gap, capped at 1.5× the normal share. If the user is ahead, TaxPot saves less until they're level. It never refunds.
- **"Am I on track?"** sits at the top of every records page: on track, behind by ₦X or ahead by ₦X, plus the year's estimated tax against what's been saved.
- **[Free tax calculator](https://taxpot-production.up.railway.app/calculator)** needs no login or wallet. It shows the band-by-band 2026 tax after deductions, with a "Start your TaxPot" link that pre-fills the setup form.

## Reliability: every step is proven on-chain

Each money-moving step (sweep, forward, tax payment) records the current block before it sends. It counts as done only when its own transaction is mined, or a matching `Transfer` appears on-chain from that block on. A rejected send is retried and a pending one is waited for. Totals are only booked once a transfer is proven. On startup the agent re-checks any older record that was marked done without proof.

This replaced nonce comparisons after the first outside tester's run on 30 Nov. Celo's public RPC is served by several nodes, and one returned a stale nonce. The cNGN payment was rejected, and the old logic then read the moved-on nonce as "already sent". Regression tests in `src/engine/engine.test.ts` reproduce that case and others: pending, dropped, and payments that were or weren't actually sent.

## Requirements → evidence

Filled in as each item is proven on mainnet.

| Requirement | Track | Evidence |
| --- | --- | --- |
| Tagged Textile FX conversion on mainnet, in a listed corridor (USD₮→cNGN), used in the product flow | Corridors | **In the product flow:** pot payment swap [0x8b30…856a](https://celoscan.io/tx/0x8b309f85d003d12a1a133df5cef96ba11c3866f2efe9533d1649411ab7b0856a), then cNGN paid to the tax pot [0x4afe…4ad1](https://celoscan.io/tx/0x4afe58854258ea5ea0dd3976bef0c8850c7f8ee0666d96063b6f99bed7604ad1). Earlier day-0 test: approval [0xe067…3a99](https://celoscan.io/tx/0xe067005a4e40eb9bab3d0633afb8597a7d4070dba13d22316d94a3658d773a99), swap [0x271d…bcf6](https://celoscan.io/tx/0x271d712b8793d3b35bb51917d07ada56f1cec202003baa9e633707a08229bcf6): 2 USD₮ → 2,877.13616 cNGN, Textile status `filled`, tag `celo_64f0d24acbf8`, gas paid in USD₮ (CIP-64) |
| Local-stablecoin payment reaches a recipient outside the team | Corridors | **First outside tester, 30 Nov** ([records](https://taxpot-production.up.railway.app/pot/pot_mx3ikmcq4xaj), ₦5m projected income): paid 10.1 USD₮ from their own wallet ([0xbfdf…19b3](https://celoscan.io/tx/0xbfdff4c3655c512471d8a98d8446808e8e9ed2a643c4010c370fed656b5619b3)) → swept ([0xeab0…8b1d](https://celoscan.io/tx/0xeab009f7d0edc80077ecee7550d186af9d10f63878414c1dc9fa869949518b1d)) → 8.68896 USD₮ forwarded to them ([0x399f…2494](https://celoscan.io/tx/0x399f583e341d2a464d30ef227e9ecd1d95bfa5b5886e317d625122c20da92494)) → Textile swap 1.39104 USD₮ → 2,011.629235 cNGN ([0xf2ac…f990](https://celoscan.io/tx/0xf2ac7d22333c1c7bb118ae3bfa6ff13cbc99e24b3d4c1aa5a7a6d4dca2f1f990)) → **cNGN paid to the tester's own tax-pot wallet** ([0x7ce1…1212](https://celoscan.io/tx/0x7ce12ef287bb1c6cf737280e25a14ed0597db4c9273ab9319af3849928b11212)). The tester's run exposed a bug (a stale RPC nonce made the cNGN payment look sent when it wasn't); fixed in `3bdb19a`, after which the agent delivered the cNGN itself. See *Reliability* below. **Second outside tester, 30 Nov, after the fix** ([records](https://taxpot-production.up.railway.app/pot/pot_mx3nve4v3lei), ₦5m): 10 USD₮ from their own wallet ([0x06ac…acfd](https://celoscan.io/tx/0x06ac59aaef750af81304d797be4de39c34682e023baba187b4b5d8812a1bacfd)) → swept ([0x3fdc…6dea](https://celoscan.io/tx/0x3fdc225dcca9193f7c790df2441669c07449084b8c4caf2daeffbb638b456dea)) → 8.60276 USD₮ forwarded ([0xfdf9…c708](https://celoscan.io/tx/0xfdf91317c152aa8e55d9c6b623c6394de4be6f53fba492ac6af33b5962c5c708)) → swap 1.37724 USD₮ → 1,992.889386 cNGN ([0x30d6…00df](https://celoscan.io/tx/0x30d61fd5d62f66b435b0101a2f1955606776269de39199b2cf529ece405000df)) → **cNGN in their tax-pot wallet** ([0xb726…ce12](https://celoscan.io/tx/0xb7267298beb0b8b014d6a51cfd414a91fdddf3d59e0157fe9a586fffff87ce12)), all in 12 blocks, all tagged **Third outside tester, 4 Dec, on the redesigned app** ([records](https://taxpot-production.up.railway.app/pot/pot_mx91z6tzn7uj), ₦1.4m, so 6.43%): two payments of 12 USD₮ from their own wallet ([0xab3f…41d7](https://celoscan.io/tx/0xab3f93ba44b79c54a76b5e180a4c7875e4a29e4a82380d91790beccea5f241d7), [0xdeea…2145](https://celoscan.io/tx/0xdeea824430b7b82e8be2c6679999b9089807ed22a4dc8ea8c1d1f94d75bc2145)), each swept and forwarded at exactly 6.43%. Textile first had no makers online; TaxPot retried by itself five minutes later and swapped 1.54147 USD₮ → 2,235.985572 cNGN ([0x29be…d277](https://celoscan.io/tx/0x29be8385d8aef6956d726a0e566b68ae47363b1c834d43d045268eb6b67bd277)) → **cNGN in their tax-pot wallet** ([0x41cc…ad8b](https://celoscan.io/tx/0x41cc69f938ecd893aa11a281b40c2aecd7f8ee34bd1f54b9c87fb5b35d31ad8b)), all tagged |
| ERC-8004 identity | All | Agent **#10160** on the Identity Registry `0x8004…a432`, owned by the agent wallet; registration [0x54f6…a1f9](https://celoscan.io/tx/0x54f6be41888041abdedc3f7cc4337c5bac76dee2549e7f93b654b0e7f2a7a1f9) (tagged, gas in USD₮); card [`public/agent.json`](public/agent.json) lists it under `registrations` |
| Product features live on mainnet (M5–M8) | Corridors | **Deductions (1 Dec):** a pot with ₦1.5m rent and pension saved exactly 11.28% of a 10.98 USD₮ payment: swept ([0xac14…a491](https://celoscan.io/tx/0xac14f15c2fcf09d85456721eaaca887cd4033c5c4520a99eae8c70160874a491)), 1.238544 USD₮ swapped on Textile ([0x36c9…3fb9](https://celoscan.io/tx/0x36c9d39f9bbe2711991a811aa60794cd62bd4fac4750c29ab6a9530dde023fb9)), 1,789.097502 cNGN to the tax pot ([0x5685…50ba](https://celoscan.io/tx/0x5685a9c1989e471f4176365254a8e715020d23118eb3619eed877d32ab1650ba)). **Invoice (2 Dec):** an $11 invoice paid to its own address, swept ([0xaad0…c979](https://celoscan.io/tx/0xaad00d1ffc7dbb5a1c75c51fe54c8953bcc1d7db086e1f854a2a24ada91dc979)), forwarded ([0xd6ae…a9ca](https://celoscan.io/tx/0xd6ae5582ebbbf932521614de0f0294b0e4a317f574b016d5c2a7018469faa9ca)), swapped on Textile ([0xa492…e581](https://celoscan.io/tx/0xa49237e3486b70956bbaf3d11b96576ca375a0c8af06c90203dbdc2ca0f0e581)) and paid to the tax pot as cNGN ([0xe276…08d9](https://celoscan.io/tx/0xe276d00a5c6ea2c93599fce44ba878e322a906351f6b99726fb022c8802e08d9)); the year-end PDF matched the chain. **Wallet sign-in** tested live in Zerion. |
| Attribution tag on every counted transaction | All | Tag `celo_64f0d24acbf8`, added by `withAttribution` in `src/lib/chain.ts`; both day-0 transactions decode to it |
| x402 PayTo address registered on Loops House | All | PayTo is the agent wallet `0x4279…68F7`, which is the Loops House agent wallet on file (playground shows tag seen on-chain and ERC-8004 registered); agent card sets `x402Support: true` with the endpoint |
| Agent registered with Self Agent ID on mainnet | Self | agentId **230** (second agent from the same passport: **238**): [agent-api.self.xyz/api/agent/info/42220/230](https://agent-api.self.xyz/api/agent/info/42220/230) shows `isVerified: true`, passport strength, proof fresh until 2027-11-27; owned by the agent wallet |
| At least one x402 payment through Celo's facilitator | Self | Two settled 0.01 USD₮ payments to the agent wallet, each paid by a Self-verified agent: agent #230 [0x6a5a…adec](https://celoscan.io/tx/0x6a5a59bff3ef4f1f6b0c324f582e530d9d0e922a340a00431e08fade32c2adec), agent #238 [0x2a12…d797](https://celoscan.io/tx/0x2a126f02bea7be02ae38e7f870da6f9072b6d954af764f3d916a148126ddd797) (submitted by the facilitator `0x0d74…fb48`). Re-run 5 Dec for the demo video: [0x9263…88fe](https://celoscan.io/tx/0x9263bb1d3c91654eb61cf46ea8b2d9e07f2def449f137a9c7de618341fd888fe) (#230) and [0x877b…5a97](https://celoscan.io/tx/0x877b0925d2be00018d84a920268801b89fe220abbfcf95c28dc0c12f93655a97) (#238), both submitted by Celo's facilitator. |
| Identity changes what the service does (`SelfAgentVerifier` check before serving or limiting) | Self | The paid service checks the human proof **before** asking for payment: [`src/x402/service.ts#L84`](https://github.com/lahdlahd/taxpot/blob/main/src/x402/service.ts#L84) (`SelfAgentVerifier.verify` on the raw body; unverified → 403), verifier built in [`src/x402/live.ts#L19`](https://github.com/lahdlahd/taxpot/blob/main/src/x402/live.ts#L19) (mainnet, `sybilLimit(3)`). The human's nullifier then decides the tax rate and the limits: per-person ledger and limits in [`src/people.ts`](https://github.com/lahdlahd/taxpot/blob/main/src/people.ts), enforced at [`src/x402/service.ts#L108`](https://github.com/lahdlahd/taxpot/blob/main/src/x402/service.ts#L108), applied to every split at [`src/engine/engine.ts#L93`](https://github.com/lahdlahd/taxpot/blob/main/src/engine/engine.ts#L93) |
| Demo: verified agent served, unverified turned away, two agents from one person share one tax band | Self | Live run 28 Nov (`npm run m3:demo`): unverified agent → 403, never charged; agent #230 paid and served at 11% on ₦3m; agent #238 (same passport, `sameHuman(230, 238) = true`) paid and served, and both pots moved to **14.5% on ₦6m combined**. Records: [#230's pot](https://taxpot-production.up.railway.app/pot/pot_mx0s3xnoxq4p), [#238's pot](https://taxpot-production.up.railway.app/pot/pot_mx0s40igbs2l). Re-run on camera 5 Dec: same result (unverified refused, #230 and #238 served, 14.5% on ₦6m combined). **In the demo video at 1:15–1:29.** |
| Public X post tagging @selfxyz and @Celo, with demo clip and repo | Self | [x.com/_joelad/status/2129657384050085950](https://x.com/_joelad/status/2129657384050085950) (6 Dec): what TaxPot does, the demo video (Self demo at 1:15–1:29), repo link, tags @Celo and @selfxyz |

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
