/**
 * Server-rendered pages, built on the design system in ui.ts. Every value is escaped.
 * Public pages: landing (/), create a pot (/new), calculator, records (/pot/:id, read-only),
 * ask (/pot/:id/ask), invoice (/i/:id), sign-in. The signed-in app shell is in app.ts.
 */
import { BANDS_2026, effectiveRate } from "../tax/nigeria2026.js";
import { DEDUCTION_FIELDS, RENT_RELIEF_CAP_NGN, type Deductions, type TaxEstimate } from "../tax/deductions.js";
import { MIN_SWEEP_USDT, SWEEP_GAS_RESERVE_USDT } from "../engine/engine.js";
import type { Conversion, Sweep } from "../store.js";
import { usd, type PotRecords } from "./records.js";
import type { TrackState } from "../plan.js";
import { SUGGESTED, type Answer } from "../ask.js";
import {
  addr, addrBox, badge, callout, cngn, dollars, dollars2, emptyState, esc, icon, naira, progress, proof, publicPage, shell, siteFooter, stat, topbar, when, day,
  type Tone,
} from "./ui.js";

export { esc };

const MIN_PAYMENT = usd(MIN_SWEEP_USDT + SWEEP_GAS_RESERVE_USDT);
const AGENT = "0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7";

export type FormValues = {
  label?: string;
  income?: string;
  main?: string;
  tax?: string;
} & { [K in keyof Deductions]?: string };

// ---------- shared pieces ----------

export const NOTICES = callout(
  "warn",
  `<p><b>Not tax advice.</b> TaxPot estimates Nigerian personal income tax under the Nigeria Tax Act 2025 from your projected yearly income and the deductions you enter. It doesn't check your documents or file anything.</p>
<p><b>TaxPot briefly holds your money.</b> Payments land at a deposit address the agent controls, then go out within about a minute: the rest to your main wallet in USD₮, the tax share to your tax-pot wallet in cNGN. This is a hackathon build, so only send amounts you're comfortable testing with.</p>
<p><b>USD₮ on Celo only.</b> Send at least ${dollars(MIN_PAYMENT)} per payment. Other tokens or networks sent to a deposit address aren't processed.</p>`,
);

const RECEIPTS = callout("info", `<p><b>Keep receipts for every deduction you claim.</b> The law requires documents for each one. TaxPot doesn't check them.</p>`);

/** Deduction inputs: always visible, one line of help each. */
export function deductionInputs(values: FormValues, idPrefix = ""): string {
  return `<div class="grid g2">${DEDUCTION_FIELDS.map(
    (f) => `<div><label for="${idPrefix}${f.key}">${esc(f.label)}<span class="hint">${esc(f.hint)}</span></label>
<div class="input-prefix"><span>₦</span><input id="${idPrefix}${f.key}" name="${f.key}" inputmode="numeric" autocomplete="off" value="${esc(values[f.key])}" placeholder="0"></div></div>`,
  ).join("")}</div>`;
}

/** Income, deductions, chargeable income and tax, band by band. */
export function estimateTables(e: TaxEstimate, compact = false): string {
  const hide = compact ? "hide" : "hide-sm";
  const ded = e.lines.length
    ? e.lines
        .map(
          (l) =>
            `<tr><td>${esc(l.label)}${l.key === "rentPaidNgn" ? `<span class="cell-sub">20% of ${naira(l.enteredNgn)}, max ${naira(RENT_RELIEF_CAP_NGN)}</span>` : ""}</td><td class="num">−${naira(l.claimedNgn)}</td></tr>`,
        )
        .join("")
    : `<tr><td class="muted">No deductions entered</td><td class="num">₦0</td></tr>`;
  const bands = e.bands
    .filter((b) => b.taxedNgn > 0 || b.fromNgn === 0)
    .map(
      (b) =>
        `<tr><td>${b.toNgn === Infinity ? `Above ${naira(b.fromNgn)}` : `${naira(b.fromNgn)} – ${naira(b.toNgn)}`}</td><td class="num">${(b.rate * 100).toFixed(0)}%</td><td class="num ${hide}">${naira(b.taxedNgn)}</td><td class="num">${naira(b.taxNgn)}</td></tr>`,
    )
    .join("");
  return `<h3 style="margin-bottom:10px">1. Income after deductions</h3>
<div class="table-wrap"><table><tbody>
<tr><td>Projected yearly income</td><td class="num">${naira(e.grossNgn)}</td></tr>${ded}
<tr class="total"><td>Chargeable income</td><td class="num">${naira(e.chargeableNgn)}</td></tr></tbody></table></div>
<h3 style="margin:20px 0 10px">2. Tax, band by band</h3>
<div class="table-wrap"><table><thead><tr><th>Band</th><th class="num">Rate</th><th class="num ${hide}">Taxed</th><th class="num">Tax</th></tr></thead><tbody>${bands}
<tr class="total"><td>Total tax for the year</td><td></td><td class="${hide}"></td><td class="num">${naira(e.annualTaxNgn)}</td></tr></tbody></table></div>
<h3 style="margin:20px 0 6px">3. Your rate</h3>
<p class="muted" style="margin:0">${naira(e.annualTaxNgn)} ÷ ${naira(e.grossNgn)} = <b style="color:var(--ink)">${(e.rateOnGross * 100).toFixed(2)}%</b> of each payment.</p>`;
}

const STATUS: Record<string, [string, Tone]> = { done: ["Done", "green"], failed: ["Failed", "red"], no_quote: ["Waiting for a quote", "amber"] };
export const statusBadge = (s: string) => {
  const [t, tone] = STATUS[s] ?? ["In progress", "neutral"];
  return badge(t, tone);
};

const INVOICE_BADGE: Record<string, [string, Tone]> = {
  unpaid: ["Unpaid", "neutral"],
  part_paid: ["Part-paid", "amber"],
  paid: ["Paid", "green"],
  overpaid: ["Overpaid", "gold"],
  cancelled: ["Cancelled", "red"],
};
export const invoiceBadge = (status: string) => {
  const [t, tone] = INVOICE_BADGE[status] ?? [status, "neutral"];
  return badge(t, tone);
};

export const TRACK_BADGE: Record<TrackState, [string, Tone]> = {
  on_track: ["On track", "green"],
  ahead: ["Ahead", "green"],
  behind: ["Behind", "amber"],
  no_tax: ["No tax due", "green"],
  no_payments: ["No payments yet", "neutral"],
};

/** Payments table (stacked cards on phones). */
export function paymentsTable(rows: { s: Sweep; r: PotRecords }[], showPot = false): string {
  const body = rows
    .map(({ s, r }) => {
      const inv = s.invoiceId ? r.invoices.find((i) => i.id === s.invoiceId) : undefined;
      const who = inv ? `${esc(inv.clientName)}<span class="cell-sub">${esc(inv.description)}</span>` : `<span class="muted">Direct to pot</span>`;
      const links = [proof(s.sweepTx, "Received"), proof(s.forwardTx, "To wallet")].filter(Boolean).join("");
      return `<tr><td class="first" data-label="">${esc(day(s.createdAt))}<span class="cell-sub">${esc(when(s.createdAt).slice(11))}${showPot ? ` · ${esc(r.pot.label)}` : ""}</span></td>
<td data-label="Client and job"><span>${who}</span></td>
<td class="num" data-label="Received">${dollars(usd(s.sweptUsdt))}</td>
<td class="num amt-green" data-label="To your wallet">${dollars(usd(s.forwardUsdt))}</td>
<td class="num amt-gold" data-label="Tax share">${dollars(usd(s.taxUsdt))}</td>
<td data-label="Status">${statusBadge(s.status)}</td>
<td data-label="Proof"><span class="links">${links || '<span class="muted">—</span>'}</span></td></tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="stack"><thead><tr><th>Date</th><th>Client and job</th><th class="num">Received</th><th class="num">To your wallet</th><th class="num">Tax share</th><th>Status</th><th>Proof</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

export function conversionsTable(rows: Conversion[]): string {
  const body = rows
    .map((c) => {
      const links = [proof(c.swapTx, "Swap"), proof(c.payTx, "To tax pot")].filter(Boolean).join("");
      return `<tr><td class="first" data-label="">${esc(day(c.createdAt))}<span class="cell-sub">${esc(when(c.createdAt).slice(11))}</span></td>
<td class="num" data-label="USD₮ sold">${dollars(usd(c.sellUsdt))}</td>
<td class="num amt-gold" data-label="cNGN saved">${c.cngnOut ? cngn(usd(c.cngnOut)) : "—"}</td>
<td class="num" data-label="Rate">${c.ngnPerUsd ? `${naira(c.ngnPerUsd)}/$` : "—"}</td>
<td data-label="Status">${statusBadge(c.status)}${c.status === "no_quote" ? '<span class="cell-sub">Retries automatically</span>' : ""}</td>
<td data-label="Proof"><span class="links">${links || '<span class="muted">—</span>'}</span></td></tr>`;
    })
    .join("");
  return `<div class="table-wrap"><table class="stack"><thead><tr><th>Date</th><th class="num">USD₮ sold</th><th class="num">cNGN saved</th><th class="num">Rate</th><th>Status</th><th>Proof</th></tr></thead><tbody>${body}</tbody></table></div>`;
}

/** "Am I on track?": green or amber, in naira, with the year's progress. */
export function trackCard(r: PotRecords): string {
  const t = r.track;
  const amount = (abs: number, ngn: number | null) => (ngn !== null ? naira(Math.abs(ngn)) : dollars(Math.abs(abs)));
  const { year } = r;
  const pct = Math.min(100, year.progress * 100);
  const figs =
    year.projectedTaxNgn > 0
      ? `<div class="track-figs"><div><span>Estimated tax for 2026</span><b class="num">${naira(year.projectedTaxNgn)}</b></div><div class="gold"><span>Saved so far</span><b class="num">${naira(year.savedNgn)}</b></div><div><span>Of the year's tax</span><b class="num">${Math.round(pct)}%</b></div></div>${progress(pct, t.state === "behind" ? "amber" : "gold", "Tax saved against the year's estimate")}
<p class="small muted" style="margin-top:8px">Estimated tax for 2026: <b>${naira(year.projectedTaxNgn)}</b>. Saved includes tax waiting to convert.</p>`
      : "";
  const card = (cls: string, ic: "check" | "alert" | "clock", title: string, text: string) =>
    `<section class="track ${cls}" aria-label="Am I on track?"><div class="track-h"><span class="dot">${icon(ic, 20)}</span><div><p class="eyebrow" style="margin:0">Am I on track?</p><h2>${title}</h2></div></div><p>${text}</p>${figs}</section>`;
  switch (t.state) {
    case "behind":
      return card("track-behind", "alert", `You're behind by ${amount(t.gapUsd, t.gapNgn)}`, `Your plan changed after some payments came in (higher income, fewer deductions or another agent). TaxPot will save a little more from your next payments, at most half again of the usual share, until you're level.`);
    case "ahead":
      return card("track-ok", "check", `You're ahead by ${amount(t.gapUsd, t.gapNgn)}`, `You've set aside more than your current plan needs. TaxPot will save less from your next payments until you're level; what's saved stays in your tax pot.`);
    case "no_tax":
      return card("track-ok", "check", "No tax due at this income", `After deductions your income is inside the ₦800,000 tax-free band, so TaxPot forwards everything.`);
    case "no_payments":
      return card("track-neutral", "clock", "Ready for your first payment", `TaxPot will save ${r.ratePct.toFixed(1)}% of each payment.`);
    default:
      return card("track-ok", "check", "You're on track", `Everything you've been paid so far has its tax set aside.`);
  }
}

/** Calculator query string prefilled with a pot's numbers. */
export function calcQuery(r: PotRecords): string {
  const q = new URLSearchParams({ income: String(r.plan.grossNgn) });
  for (const l of r.plan.lines) q.set(l.key, String(l.enteredNgn));
  return esc(q.toString());
}

// ---------- landing ----------

export function landingPage(): string {
  const step = (n: number, ic: Parameters<typeof icon>[0], title: string, text: string) =>
    `<div class="step4"><span class="ib">${icon(ic, 22)}</span><div class="n">STEP ${n}</div><h3>${title}</h3><p>${text}</p></div>`;
  const feature = (href: string, ic: Parameters<typeof icon>[0], tone: "" | "gold" | "green", title: string, text: string) =>
    `<a class="feature" href="${href}"><span class="ib ${tone}">${icon(ic, 20)}</span><h3>${title}</h3><p>${text}</p></a>`;
  const trust = (ic: Parameters<typeof icon>[0], title: string, text: string) => `<div class="trust-item">${icon(ic, 20)}<div><b>${title}</b><span>${text}</span></div></div>`;
  const inner = `${topbar(true)}
<main id="main">
<section class="hero"><div class="container hero-in">
<div>
<p class="eyebrow" style="color:#9BE7C0">For Nigerian freelancers paid in dollars</p>
<h1>Get paid in USD₮. Your tax <em>saves itself</em> in naira.</h1>
<p class="sub">Others tell you what to save. TaxPot saves it automatically, in naira, the moment you're paid.</p>
<p class="para">Nigeria's new tax law (from 1 January 2026) means freelancers and small business owners must pay tax on all their income, including dollar payments from foreign clients. TaxPot sets aside your estimated tax in naira (cNGN) on every payment, sends you the rest, and keeps clean records for when you file.</p>
<div class="hero-ctas"><a class="btn btn-primary" href="/dashboard">Open the app ${icon("arrowRight", 18)}</a><a class="btn btn-outline-dark" href="/calculator">${icon("calculator", 18)} Try the tax calculator</a></div>
<div class="hero-note"><span>${icon("check", 16)}No sign-up: just your wallet</span><span>${icon("check", 16)}Live on Celo mainnet</span><span>${icon("check", 16)}Every step on Celoscan</span></div>
</div>
<div class="splitcard" aria-label="Example: how one payment is split">
<p class="eyebrow">One payment, split in seconds</p>
<div class="row"><span class="bub bub-in">${icon("banknote", 20)}</span><div><b>$500.00</b><span>Received from your client, in USD₮</span></div></div>
<div class="arrow">${icon("split", 20)}</div>
<div class="row"><span class="bub bub-gold">${icon("coins", 20)}</span><div><b class="gold-t">₦86,400</b><span>Saved for tax, in naira (cNGN), in your own tax pot</span></div></div>
<div class="row"><span class="bub bub-green">${icon("wallet", 20)}</span><div><b class="green-t">$440.00</b><span>Sent to your wallet, in USD₮</span></div></div>
<div class="foot"><span>Example at a 12% rate and ≈₦1,440 per $</span><span>${icon("shield", 14)} Proof for every step</span></div>
</div>
</div></section>

<section class="section" id="how"><div class="container">
<div class="section-h"><p class="eyebrow">How it works</p><h2>Set it up once. Every payment after that handles its own tax.</h2></div>
<div class="steps4">
${step(1, "coins", "Create your TaxPot", "Your income and deductions set your tax rate under the 2026 rules.")}
${step(2, "invoice", "Get paid", "Send your client an invoice link, or share your deposit address.")}
${step(3, "split", "It splits itself", "Your tax share is saved in naira; the rest goes to your wallet, within about a minute.")}
${step(4, "target", "Stay on track", "Check your status, ask TaxPot, and download your year-end report.")}
</div></div></section>

<section class="section" style="padding-top:0"><div class="container">
<div class="section-h"><p class="eyebrow">Features</p><h2>Everything you need for your 2026 tax.</h2><p>All in one place, all paid for by your own payments: no subscription.</p></div>
<div class="features">
${feature("/dashboard", "target", "green", "Am I on track?", "See your savings against the year's estimated tax, in naira. Fall behind and TaxPot catches up.")}
${feature("/calculator", "receipt", "", "Deductions", "Rent relief, pension, NHIS, NHF, insurance, home-loan interest and work expenses lower your rate.")}
${feature("/dashboard", "invoice", "", "Invoice links", "Each invoice gets its own payment address and QR code, so every payment matches its client.")}
${feature("/dashboard", "chat", "", "Ask TaxPot", "\"How much have I saved?\" \"Can I claim my rent?\" Instant answers from your own records.")}
${feature("/dashboard", "download", "gold", "Year-end report", "One click for a PDF or CSV: every payment, client, rate and Celoscan proof.")}
${feature("/calculator", "calculator", "", "Tax calculator", "Free, no wallet needed: your 2026 tax band by band, with your effective rate.")}
</div></div></section>

<section class="section" style="padding-top:0"><div class="container">
<div class="trust">
<div><p class="eyebrow" style="color:#9BE7C0">Open by design</p><h2>Every step is public on Celo.</h2><p style="margin-top:12px">TaxPot is an agent on Celo mainnet. Each payment, conversion and transfer is an on-chain transaction you can check yourself.</p>
<span class="celo-badge"><i></i>Built on Celo</span></div>
<div class="trust-list">
${trust("swap", "Textile FX conversion", `Tax share swapped USD₮ → cNGN. <a href="https://celoscan.io/tx/0xa49237e3486b70956bbaf3d11b96576ca375a0c8af06c90203dbdc2ca0f0e581" rel="noopener">See one</a>`)}
${trust("coins", "cNGN in your own wallet", `Naira savings go to a wallet only you control. <a href="https://celoscan.io/tx/0xe276d00a5c6ea2c93599fce44ba878e322a906351f6b99726fb022c8802e08d9" rel="noopener">See one</a>`)}
${trust("userCheck", "Self-verified agents", `Other agents pay over x402; Self Agent ID proves a real human. <a href="https://agent-api.self.xyz/api/agent/info/42220/230" rel="noopener">Agent 230</a>`)}
${trust("shield", "Celoscan proof", `ERC-8004 agent #10160. <a href="https://celoscan.io/address/${AGENT}" rel="noopener">The agent's wallet</a>`)}
</div></div>
</div></section>
</main>
${siteFooter()}`;
  return shell("TaxPot: get paid in USD₮, your tax saves itself in naira", inner);
}

// ---------- create a pot ----------

export function newPotPage(values: FormValues = {}, error?: string): string {
  const bands = BANDS_2026.map((b, i) => {
    const from = BANDS_2026.slice(0, i).reduce((s, x) => s + x.width, 0);
    return `${(b.rate * 100).toFixed(0)}% ${b.width === Infinity ? `above ${naira(from)}` : `on ${naira(from)}–${naira(from + b.width)}`}`;
  }).join(" · ");
  return publicPage(
    "Create a pot · TaxPot",
    `<div class="page-h"><div><p class="eyebrow">Create a pot</p><h1>Set up your TaxPot</h1><p>Three short steps. You'll get a deposit address to share with clients; every payment to it saves your tax automatically.</p></div></div>
<div class="split-main">
<form class="card" method="post" action="/pots" novalidate>
${error ? `<div style="margin-bottom:16px">${callout("error", `<p>${esc(error)}</p>`)}</div>` : ""}
<div class="form-step-h" style="margin-top:0"><span class="stepnum">1</span><div><h3>About this income</h3><p>Your projected yearly income sets your tax rate.</p></div></div>
<div class="field"><label for="label">Pot name<span class="hint">Shown on your records, e.g. your name or the work</span></label>
<input id="label" name="label" maxlength="40" required value="${esc(values.label)}" placeholder="Amaka design work"></div>
<div class="field"><label for="income">Projected yearly income<span class="hint">Before tax: for freelancers, what clients will pay you this year. You can change it later.</span></label>
<div class="input-prefix"><span>₦</span><input id="income" name="income" inputmode="numeric" required value="${esc(values.income)}" placeholder="5,000,000"></div></div>

<div class="form-step"><div class="form-step-h"><span class="stepnum">2</span><div><h3>Your two wallets</h3><p>Two different Celo wallets you control. TaxPot never asks for keys.</p></div></div>
<div class="field"><label for="main">${icon("wallet", 16)} Main wallet<span class="hint">Receives the rest of each payment in USD₮. It's also the wallet you'll sign in with to manage your pots.</span></label>
<input id="main" name="main" class="mono" required autocomplete="off" spellcheck="false" value="${esc(values.main)}" placeholder="0x…"></div>
<div class="field"><label for="tax">${icon("coins", 16)} Tax-pot wallet<span class="hint">Receives your tax savings in naira (cNGN). Use a separate wallet so the savings stay apart from spending money.</span></label>
<input id="tax" name="tax" class="mono" required autocomplete="off" spellcheck="false" value="${esc(values.tax)}" placeholder="0x…"></div></div>

<div class="form-step"><div class="form-step-h"><span class="stepnum">3</span><div><h3>Deductions <span class="optional">Optional</span></h3><p>Yearly amounts in naira. They come off your income before tax and lower your rate. Leave blank if they don't apply.</p></div></div>
${deductionInputs(values)}
<div style="margin-top:16px">${RECEIPTS}</div></div>

<div class="form-actions"><button class="btn btn-primary" type="submit">${icon("check", 18)} Create my pot</button><a class="btn btn-ghost" href="/calculator">${icon("calculator", 18)} Work out my tax first</a></div>
<p class="small muted" style="margin:16px 0 0">2026 bands: ${esc(bands)}.</p>
</form>
<aside class="stack sticky">
<div class="card"><h3 style="margin-bottom:12px">What happens next</h3>
<ol style="margin:0;padding-left:20px;color:var(--muted)"><li style="margin-bottom:8px">You get a <b style="color:var(--ink)">deposit address</b> and a records page.</li><li style="margin-bottom:8px">Share the address, or send clients invoice links from the app.</li><li>Each USD₮ payment is split within about a minute: <span class="gold-t" style="font-weight:600">tax to your tax pot in naira</span>, <span class="green-t" style="font-weight:600">the rest to your main wallet</span>.</li></ol></div>
${NOTICES}
</aside>
</div>`,
  );
}

/** Kept for callers of the old name: the setup form now lives at /new. */
export const homePage = newPotPage;

// ---------- records (read-only) ----------

export function potPage(r: PotRecords, justCreated: boolean, owner = false): string {
  const { pot, year } = r;
  const taxFree = r.ratePct === 0;
  const created = justCreated
    ? `<section class="card" style="border-color:rgba(14,159,90,.4);margin-bottom:24px"><div class="card-h" style="margin-bottom:8px"><h2>${icon("check", 22)} Your pot is ready</h2>${badge("Live on Celo", "green")}</div>
<p>Send <b>USD₮ on Celo</b> to this deposit address (at least ${dollars(MIN_PAYMENT)}). Give it to clients or payout agents as your payment address.</p>
${addrBox(pot.depositAddress, "deposit", "deposit address")}
<p class="small muted" style="margin:12px 0 0">Bookmark this page. To manage your pots, send invoices and download reports, <a href="/signin">sign in with your main wallet</a>.</p></section>`
    : "";
  const selfCard = r.verifiedPerson
    ? `<section class="card"><div class="card-h"><h2>${icon("userCheck", 20)} One tax year per person</h2>${badge("Self Agent ID", "green", "shield")}</div>
<p>This pot was created by a <b>Self Agent ID</b>-verified agent. Every agent the same person registers shares one ledger, so the ₦800,000 tax-free band is used once, on their combined income.</p>
<div class="table-wrap"><table><thead><tr><th>Self agent</th><th class="num">Income stream</th><th>Pot</th></tr></thead><tbody>${r.verifiedPerson.streams
        .map((x) => `<tr><td><a href="https://agent-api.self.xyz/api/agent/info/42220/${esc(x.agentId)}" rel="noopener">#${esc(x.agentId)}</a></td><td class="num">${naira(x.incomeNgn)}</td><td>${x.potId === pot.id ? "This pot" : "Another pot"}</td></tr>`)
        .join("")}</tbody></table></div></section>`
    : "";
  const rateLine = `${
    r.verifiedPerson
      ? `This income stream: ${naira(pot.projectedIncomeNgn)} a year. Self-verified person with ${r.verifiedPerson.agents} agent${r.verifiedPerson.agents === 1 ? "" : "s"}, combined projected income ${naira(r.rateIncomeNgn)}`
      : `Projected income ${naira(pot.projectedIncomeNgn)} a year`
  }${r.plan.deductionsNgn > 0 ? `, less ${naira(r.plan.deductionsNgn)} in deductions` : ""} → TaxPot saves <b>${r.ratePct.toFixed(1)}%</b> of each payment${taxFree ? " (inside the ₦800,000 tax-free band, so nothing is held back)" : ""}.`;

  return publicPage(
    `${pot.label} · TaxPot records`,
    `${created}
<div class="page-h"><div><span class="readonly">${icon("eye", 14)} Read-only view</span><h1 style="margin-top:12px">${esc(pot.label)}</h1><p>${rateLine}</p></div>
<div style="display:flex;gap:8px;flex-wrap:wrap">${owner ? `<a class="btn btn-primary" href="/dashboard#${esc(pot.id)}">${icon("receipt", 18)} Update income and deductions</a>` : `<a class="btn btn-secondary" href="/signin">${icon("wallet", 18)} Owner? Sign in</a>`}<a class="btn btn-secondary" href="/pot/${esc(pot.id)}/ask">${icon("chat", 18)} Ask TaxPot</a></div></div>
${trackCard(r)}
<div class="grid g4" style="margin-top:16px">
${stat("Received", dollars(year.receivedUsd), { ic: "banknote" })}
${stat("Sent to your wallet", dollars(usd(pot.totals.forwardedUsdt)), { ic: "wallet", tone: "green" })}
${stat("Tax saved", cngn(year.savedNgn), { ic: "coins", tone: "gold", sub: "Naira, incl. tax waiting to convert" })}
${stat("Waiting to convert", dollars(year.pendingUsd), { ic: "clock", sub: "Converted at $1.20 or more" })}
</div>
<div class="grid g3 records-top" style="margin-top:24px;align-items:start">
<section class="card"><div class="card-h"><h3>${icon("wallet", 18)} Deposit address</h3>${badge("USD₮ on Celo", "neutral")}</div>
${addrBox(pot.depositAddress, undefined, "deposit address")}
<dl class="kv" style="margin-top:16px"><dt>Main wallet</dt><dd>${addr(pot.mainWallet, { label: "main wallet" })}</dd><dt>Tax-pot wallet</dt><dd>${addr(pot.taxWallet, { label: "tax-pot wallet" })}</dd></dl></section>
<section class="card"><h3 style="margin-bottom:12px">${icon("calculator", 18)} How your rate is worked out</h3>${estimateTables(r.plan, true)}
<p class="small muted" style="margin:12px 0 0">${r.plan.personal ? "Income and deductions are this person's, across all their Self-verified agents. " : ""}<a href="/calculator?${calcQuery(r)}">Try other numbers in the calculator</a>.</p></section>
${askCard(pot.id)}
</div>
<section style="margin-top:32px"><div class="card-h"><h2>${icon("list", 20)} Payments</h2><span class="muted small">${r.payments.length} so far</span></div>
${r.payments.length ? paymentsTable(r.payments.map((s) => ({ s, r }))) : `<div class="card">${emptyState("banknote", "No payments yet", "Send USD₮ on Celo to the deposit address; it shows here within about a minute.")}</div>`}</section>
<section style="margin-top:32px"><div class="card-h"><h2>${icon("swap", 20)} Tax converted to naira</h2><span class="muted small">via Textile FX</span></div>
${r.conversions.length ? conversionsTable(r.conversions) : `<div class="card">${emptyState("swap", "No conversions yet", "Small tax shares are held until they reach $1.20, then converted to cNGN in one go.")}</div>`}</section>
${selfCard ? `<div style="margin-top:32px">${selfCard}</div>` : ""}
<p class="small muted" style="margin-top:24px">Anyone with this link can see these records. Everything on it is already public on Celo.</p>
<div style="margin-top:12px">${NOTICES}</div>`,
  );
}

export function notFoundPage(): string {
  return publicPage("Not found · TaxPot", `<div class="card center-card">${emptyState("help", "Page not found", "There's no TaxPot page here.", `<a class="btn btn-primary" href="/">Go to the home page</a>`)}</div>`);
}

export function messagePage(title: string, msg: string): string {
  return publicPage(`${title} · TaxPot`, `<div class="card center-card"><h1 style="font-size:28px;margin-bottom:12px">${esc(title)}</h1><p class="muted">${esc(msg)}</p><a class="btn btn-secondary" href="/">Back to TaxPot</a></div>`);
}

/** Exposed for tests: the rate the setup page promises for an income. */
export const promisedRatePct = (income: number) => effectiveRate(income) * 100;

// ---------- calculator ----------

export function calculatorPage(values: FormValues, result: TaxEstimate | null, error?: string): string {
  const startQuery = new URLSearchParams();
  if (values.income) startQuery.set("income", values.income);
  for (const f of DEDUCTION_FIELDS) if (values[f.key]) startQuery.set(f.key, values[f.key]!);
  const monthly = result ? result.annualTaxNgn / 12 : 0;
  const resultHtml = result
    ? `<section class="track ${result.annualTaxNgn > 0 ? "track-neutral" : "track-ok"}" style="border-color:rgba(224,164,46,.45)"><p class="eyebrow">Your result</p>
<h2 style="font-size:30px">${result.annualTaxNgn > 0 ? `Your 2026 tax: ${naira(result.annualTaxNgn)}` : "No tax due"}</h2>
<p style="margin-top:8px">${
        result.annualTaxNgn > 0
          ? `That's ${(result.rateOnGross * 100).toFixed(1)}% of your income, or about ${naira(monthly)} a month. TaxPot would save ${(result.rateOnGross * 100).toFixed(1)}% of every payment for you, in naira, the moment you're paid.`
          : "After deductions your income is inside the ₦800,000 tax-free band."
      }</p>
<div class="track-figs"><div><span>Effective rate</span><b class="num">${(result.rateOnGross * 100).toFixed(2)}%</b></div><div class="gold"><span>Tax for the year</span><b class="num">${naira(result.annualTaxNgn)}</b></div><div><span>Per month</span><b class="num">${naira(monthly)}</b></div></div>
<a class="btn btn-primary" href="/new?${esc(startQuery.toString())}">Start your TaxPot ${icon("arrowRight", 18)}</a></section>
<section class="card">${estimateTables(result)}</section>`
    : `<section class="card">${emptyState("calculator", "Your tax will show here", "Enter your yearly income, and any deductions, then tap <b>Work out my tax</b>.")}</section>`;
  return publicPage(
    "Nigeria 2026 income tax calculator · TaxPot",
    `<div class="page-h"><div><p class="eyebrow">Free tax calculator</p><h1>How much tax will you pay in 2026?</h1><p>For the Nigeria Tax Act 2025: enter your yearly income and any deductions, and see your tax band by band. No sign-up, no wallet.</p></div></div>
<div class="split-main">
<form class="card" method="get" action="/calculator">
${error ? `<div style="margin-bottom:16px">${callout("error", `<p>${esc(error)}</p>`)}</div>` : ""}
<div class="field"><label for="income">Yearly income<span class="hint">Before tax; for freelancers, what clients pay you</span></label>
<div class="input-prefix"><span>₦</span><input id="income" name="income" inputmode="numeric" required value="${esc(values.income)}" placeholder="5,000,000"></div></div>
<div class="form-step"><div class="form-step-h"><span class="stepnum">${icon("receipt", 14)}</span><div><h3>Deductions <span class="optional">Optional</span></h3><p>Yearly amounts in naira. Leave blank if they don't apply.</p></div></div>
${deductionInputs(values)}</div>
<div class="form-actions"><button class="btn btn-primary" type="submit">${icon("calculator", 18)} Work out my tax</button></div>
</form>
<div class="stack">${resultHtml}</div>
</div>
<div style="margin-top:24px">${callout("info", `<p><b>Estimates only, not tax advice.</b> Bands and deductions follow the Nigeria Tax Act 2025 (effective 1 January 2026): 0% on the first ₦800,000 of chargeable income, then 15%, 18%, 21%, 23% and 25%. Rent relief is 20% of rent paid, up to ₦500,000. Work expenses count only for non-salary income and must be wholly for earning it. Keep documents for every deduction.</p>`)}</div>`,
  );
}

// ---------- sign-in ----------

/** Wallet sign-in. `enabled` is false when the host has no SESSION_SECRET. */
export function signinPage(enabled: boolean, next = "/dashboard"): string {
  return publicPage(
    "Connect wallet · TaxPot",
    `<div class="center-card">
<section class="card" style="text-align:center;padding:40px 28px">
<span class="empty-ic" style="background:var(--green-soft);color:var(--green-text)">${icon("wallet", 24)}</span>
<h1 style="font-size:28px;margin:8px 0 10px">Connect your wallet</h1>
<p class="muted" style="max-width:440px;margin:0 auto 24px">Connect the wallet you use as your <b style="color:var(--ink)">main wallet</b> to see your pots. You'll see every pot paid to it, on any phone or computer.</p>
${
  enabled
    ? `<button class="btn btn-primary btn-block" id="signin" type="button" data-next="${esc(next)}">${icon("wallet", 18)} Connect wallet</button>
<p id="signin-msg" class="muted small" style="margin:12px 0 0">Your wallet will ask you to sign a short message. It's free and sends no transaction.</p>`
    : callout("error", `<p>Sign-in isn't switched on for this site yet.</p>`)
}
<p class="small" style="margin:20px 0 0"><a href="/new">New here? Create a pot first</a></p>
</section>
<div class="stack" style="margin-top:16px">
${callout("info", `<p><b>On a phone?</b> Open this page in your wallet app's browser (MetaMask, Zerion and others). <b>On a computer?</b> Use a wallet extension such as MetaMask.</p>`)}
${callout("warn", `<p><b>Your wallet may warn about this site.</b> Many wallets flag any site they haven't reviewed yet. Connecting only shares your address. The message to sign starts with this site's name, says "This is free and sends no transaction" and shows Chain ID 42220 (Celo). TaxPot never asks for your recovery phrase or for a transaction to sign in.</p>`)}
${callout("info", `<p><b>Lost your records link?</b> Signing in with the main wallet brings back every pot paid to it.</p>`)}
</div></div>`,
    { scripts: enabled ? ["/static/signin.js"] : [] },
  );
}

// ---------- dashboard (interim; replaced by the app shell in UI-2) ----------

function editForm(r: PotRecords): string {
  const values: FormValues = { income: String(r.pot.projectedIncomeNgn) };
  for (const l of r.plan.lines) values[l.key] = String(l.enteredNgn);
  const id = esc(r.pot.id);
  return `<details class="more" style="margin-top:12px"><summary>${icon("receipt", 18)} Update income and deductions</summary><div class="more-b">
<form method="post" action="/dashboard/pots/${id}">
<div class="field"><label for="income-${id}">Projected yearly income<span class="hint">Total before deductions${r.plan.personal ? "; this agent's income stream" : ""}. Rent, pension and expenses go below.</span></label>
<div class="input-prefix"><span>₦</span><input id="income-${id}" name="income" inputmode="numeric" required value="${esc(values.income)}"></div></div>
<div class="field">${deductionInputs(values, `${id}-`)}</div>
<p class="small muted" style="margin:12px 0 0">Now: ${naira(r.plan.grossNgn)} income − ${naira(r.plan.deductionsNgn)} deductions = ${naira(r.plan.chargeableNgn)} chargeable → ${naira(r.plan.annualTaxNgn)} tax, so ${r.ratePct.toFixed(1)}% of each payment. Changes apply to your next payments; TaxPot catches up gradually. Wallets can't be changed here.</p>
<div class="form-actions"><button class="btn btn-primary" type="submit">Save changes</button></div>
</form></div></details>`;
}

function invoicesBlock(r: PotRecords): string {
  const id = esc(r.pot.id);
  const rows = r.invoices
    .map(
      (i) => `<tr><td class="first" data-label="">${esc(i.clientName)}<span class="cell-sub">${esc(i.description)}</span></td><td class="num" data-label="Amount">${dollars(i.amountUsd)}</td><td class="num" data-label="Received">${dollars(i.receivedUsd)}</td><td data-label="Status">${invoiceBadge(i.status)}</td>
<td data-label=""><a href="/i/${esc(i.id)}">Client link</a>${i.status === "unpaid" ? ` <form method="post" action="/dashboard/invoices/${esc(i.id)}/cancel" style="display:inline"><button class="btn btn-sm btn-danger" type="submit">Cancel</button></form>` : ""}</td></tr>`,
    )
    .join("");
  return `<details class="more" style="margin-top:12px"${r.invoices.length ? " open" : ""}><summary>${icon("invoice", 18)} Invoices (${r.invoices.length})</summary><div class="more-b">
${rows ? `<div class="table-wrap"><table class="stack"><thead><tr><th>Client and job</th><th class="num">Amount</th><th class="num">Received</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>` : ""}
<form method="post" action="/dashboard/pots/${id}/invoices" style="margin-top:12px"><div class="grid g2">
<div><label for="cn-${id}">Client name</label><input id="cn-${id}" name="clientName" maxlength="60" required placeholder="Bola Studios"></div>
<div><label for="am-${id}">Amount in USD₮</label><input id="am-${id}" name="amount" inputmode="decimal" required placeholder="150"></div>
<div><label for="ds-${id}">Job</label><input id="ds-${id}" name="description" maxlength="140" required placeholder="Logo design, 3 concepts"></div>
<div><label for="dd-${id}">Due date <span class="optional">Optional</span></label><input id="dd-${id}" name="dueDate" type="date"></div>
</div><div class="form-actions"><button class="btn btn-primary" type="submit">${icon("plus", 18)} Create invoice link</button></div></form></div></details>`;
}

export function dashboardPage(address: string, pots: PotRecords[], notice?: { ok: boolean; text: string }): string {
  const totalReceived = pots.reduce((s, r) => s + r.year.receivedUsd, 0);
  const totalSaved = pots.reduce((s, r) => s + usd(r.pot.totals.cngnSaved), 0);
  const cards = pots
    .map((r) => {
      const [label, tone] = TRACK_BADGE[r.track.state];
      return `<section class="card" id="${esc(r.pot.id)}"><div class="card-h"><h2>${esc(r.pot.label)}</h2>${badge(label, tone)}</div>
<p>Saves <b>${r.ratePct.toFixed(1)}%</b> of each payment · received ${dollars(r.year.receivedUsd)} · tax saved <span class="gold-t">${cngn(usd(r.pot.totals.cngnSaved))}</span>${r.plan.deductionsNgn > 0 ? ` · deductions ${naira(r.plan.deductionsNgn)}` : ""}</p>
<p class="small muted">Deposit ${addr(r.pot.depositAddress, { qr: true, label: "deposit address" })}</p>
<div class="chips"><a class="chip" href="/pot/${esc(r.pot.id)}">${icon("eye", 16)}&nbsp;Records</a><a class="chip" href="/pot/${esc(r.pot.id)}/ask">${icon("chat", 16)}&nbsp;Ask TaxPot</a><a class="chip" href="/dashboard/report.pdf?pot=${esc(r.pot.id)}">${icon("download", 16)}&nbsp;2026 report: PDF</a><a class="chip" href="/dashboard/report.csv?pot=${esc(r.pot.id)}">CSV</a></div>
${invoicesBlock(r)}
${editForm(r)}
</section>`;
    })
    .join("");
  return publicPage(
    "My pots · TaxPot",
    `<div class="page-h"><div><h1>My pots</h1><p>Signed in as ${addr(address, { label: "your wallet" })} <span class="mono small" style="display:none">${esc(address)}</span></p></div>
<div style="display:flex;gap:8px"><a class="btn btn-primary" href="/new?main=${esc(address)}">${icon("plus", 18)} Create a pot</a><form method="post" action="/auth/signout"><button class="btn btn-secondary" type="submit">${icon("logout", 18)} Sign out</button></form></div></div>
${notice ? `<div style="margin-bottom:16px">${callout(notice.ok ? "ok" : "error", `<p>${esc(notice.text)}</p>`)}</div>` : ""}
${
  pots.length
    ? `<div class="grid g3" style="margin-bottom:16px">${stat("Pots", String(pots.length), { ic: "layers" })}${stat("Received", dollars(totalReceived), { ic: "banknote" })}${stat("Tax saved", cngn(totalSaved), { ic: "coins", tone: "gold" })}</div>
<p style="margin:0 0 16px"><b>Year-end tax report, all pots:</b> <a href="/dashboard/report.pdf?pot=all">PDF</a> · <a href="/dashboard/report.csv?pot=all">CSV</a></p><div class="stack">${cards}</div>`
    : `<div class="card">${emptyState("coins", "No pots pay this wallet yet", "Create a pot with this wallet as the main wallet, and it shows up here.", `<a class="btn btn-primary" href="/new?main=${esc(address)}">${icon("plus", 18)} Create a pot</a>`)}</div>`
}`,
  );
}

// ---------- invoice (client's page) ----------

export interface InvoiceView {
  id: string;
  from: string;
  clientName: string;
  description: string;
  amountUsd: number;
  receivedUsd: number;
  status: string;
  dueDate?: string;
  depositAddress: string;
  paymentUri: string;
  qrSvg: string;
}

/** The client's page: what's owed, and where to pay it. No login, no wallet connection. */
export function invoicePage(v: InvoiceView): string {
  const paid = v.status === "paid" || v.status === "overpaid";
  const left = Math.max(0, v.amountUsd - v.receivedUsd);
  const live = !paid && v.status !== "cancelled";
  const body = paid
    ? callout("ok", `<p><b>Paid, thank you.</b> This invoice has been paid in full.</p>`)
    : v.status === "cancelled"
      ? callout("error", `<p>This invoice was cancelled. Please don't pay it.</p>`)
      : `<div class="pay">
<h2 style="margin-bottom:16px">Pay ${dollars2(left)} in USD₮ on Celo</h2>
<div style="display:flex;gap:24px;flex-wrap:wrap;align-items:center">
<div style="width:184px;height:184px;background:#fff;border:1px solid var(--border);border-radius:var(--r);padding:10px;flex:none;margin:0 auto">${v.qrSvg}</div>
<div style="flex:1;min-width:240px">
<p class="label" style="margin:0 0 6px">Send to this address</p>
<div class="addrbox"><span class="mono full" id="pay-address">${esc(v.depositAddress)}</span><button class="btn btn-sm btn-secondary" type="button" id="copy-address">${icon("copy", 16)} Copy address</button></div>
<p style="margin:12px 0 0"><a class="btn btn-primary btn-block" href="${esc(v.paymentUri)}">${icon("wallet", 18)} Open in wallet app</a></p>
<p class="small muted" style="margin:8px 0 0">On a phone: scan the QR code or tap the button. Most Celo wallets then fill in the amount.</p>
</div></div>
<div style="margin-top:20px">${callout("warn", `<p><b>USD₮ on Celo only.</b> Other tokens or networks sent here aren't processed and can't be returned by TaxPot. You can pay in parts; this page updates by itself.</p>`)}</div></div>`;
  return publicPage(
    `Invoice for ${v.clientName} · TaxPot`,
    `<div class="center-card"${live ? ' data-refresh="30"' : ""}>
<section class="card" style="padding:32px">
<div class="card-h" style="margin-bottom:8px"><p class="muted" style="margin:0">Invoice from <b>${esc(v.from)}</b></p>${invoiceBadge(v.status)}</div>
<h1 style="font-size:28px;margin-bottom:6px">${esc(v.description)}</h1>
<p class="muted">For ${esc(v.clientName)}${v.dueDate ? ` · due ${esc(v.dueDate)}` : ""}</p>
<div class="grid g3 keep3" style="margin:20px 0 24px">${stat("Amount", dollars(v.amountUsd))}${stat("Received", dollars(v.receivedUsd), { tone: v.receivedUsd > 0 ? "green" : undefined })}${stat("Left to pay", dollars(left))}</div>
${body}
${live ? `<p class="small muted" style="margin:16px 0 0;display:flex;align-items:center;gap:6px">${icon("clock", 14)} Live status: checks for payments every 30 seconds.</p>` : ""}
</section>
<p class="small muted" style="margin-top:16px;text-align:center">This invoice is handled by TaxPot on Celo. When it's paid, TaxPot sets aside the payee's estimated Nigerian income tax in naira automatically and sends them the rest.</p>
</div>`,
    { scripts: live ? ["/static/invoice.js"] : [] },
  );
}

// ---------- ask (public, per pot) ----------

function askBox(potId: string, q = ""): string {
  return `<form method="get" action="/pot/${esc(potId)}/ask" style="display:flex;gap:8px;flex-wrap:wrap">
<label for="q-${esc(potId)}" class="skip">Your question</label>
<input id="q-${esc(potId)}" name="q" maxlength="300" required value="${esc(q)}" placeholder="e.g. Can I claim my rent of ₦1.2m?" style="flex:1;min-width:200px">
<button class="btn btn-primary" type="submit">Ask</button></form>
<div class="chips" style="margin-top:12px">${SUGGESTED.map((s) => `<a class="chip" href="/pot/${esc(potId)}/ask?q=${encodeURIComponent(s)}">${esc(s)}</a>`).join("")}</div>`;
}

export function askCard(potId: string): string {
  return `<section class="card"><div class="card-h" style="margin-bottom:12px"><span style="display:flex;align-items:center;gap:10px">${icon("chat", 18)}<h2>Ask TaxPot</h2></span></div>${askBox(potId)}<p class="label-est">${icon("info", 14)} Answers come from this pot's records and the 2026 rules. Estimates only, not tax advice.</p></section>`;
}

export interface AiView {
  /** "owner": show the AI button; "signin": tell them to sign in; "off": AI not configured. */
  mode: "owner" | "signin" | "off";
  answer?: { paragraphs: string[]; paymentTx?: string };
  error?: string;
}

function aiBlock(r: PotRecords, question: string, ai: AiView): string {
  if (ai.answer) {
    return `<div class="qa-a" style="margin-top:12px"><p class="eyebrow">AI answer</p>${ai.answer.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
<p class="small muted" style="margin:0">Answered by an AI model bought through buy on Celo for $0.01, paid by TaxPot over x402${ai.answer.paymentTx ? ` (<a href="https://celoscan.io/tx/${esc(ai.answer.paymentTx)}" rel="noopener">payment</a>)` : ""}. It sees this pot's summary and the 2026 rules only.</p></div>`;
  }
  if (ai.error) return `<div style="margin-top:12px">${callout("error", `<p>${esc(ai.error)}</p>`)}</div>`;
  if (ai.mode === "owner") {
    return `<form method="post" action="/pot/${esc(r.pot.id)}/ask-ai" style="margin-top:12px;display:flex;gap:12px;align-items:center;flex-wrap:wrap"><input type="hidden" name="q" value="${esc(question)}">
<button class="btn btn-secondary" type="submit">Ask the AI instead</button><span class="small muted">TaxPot pays $0.01 for it on Celo, over x402. Up to 10 a day.</span></form>`;
  }
  if (ai.mode === "signin") return `<p class="small muted" style="margin:12px 0 0">Owners can also ask an AI anything about their pot: <a href="/signin">sign in with the main wallet</a>.</p>`;
  return "";
}

export function askPage(r: PotRecords, question: string, a: Answer, ai: AiView = { mode: "off" }): string {
  return publicPage(
    `Ask TaxPot · ${r.pot.label}`,
    `<div class="center-card" style="max-width:760px">
<p class="small" style="margin:0 0 8px"><a href="/pot/${esc(r.pot.id)}">← ${esc(r.pot.label)}</a></p>
<div class="page-h" style="margin-bottom:16px"><div><h1>Ask TaxPot</h1><p>Instant answers from this pot's own records. No AI, no cost.</p></div></div>
<section class="card">
<div class="qa-q"><span>${esc(question)}</span></div>
<div class="qa-a answer">${a.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
${a.links.length ? `<div class="chips">${a.links.map((l) => `<a class="chip" href="${esc(l.href)}"${l.href.startsWith("http") ? ' rel="noopener"' : ""}>${esc(l.label)}</a>`).join("")}</div>` : ""}</div>
${aiBlock(r, question, ai)}
<p class="label-est">${icon("info", 14)} Estimates only, not tax advice.</p>
<div style="border-top:1px solid var(--border);margin-top:16px;padding-top:16px">${askBox(r.pot.id)}</div>
</section>
<div style="margin-top:16px">${callout("info", `<p><b>Estimates only, not tax advice.</b> Answers use this pot's records and the Nigeria Tax Act 2025 as TaxPot applies it. They don't know about income paid outside TaxPot. Check your position with a tax professional.</p>`)}</div>
</div>`,
  );
}
