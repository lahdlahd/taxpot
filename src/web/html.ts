/**
 * Server-rendered pages. No JavaScript; every value is escaped.
 */
import { BANDS_2026, effectiveRate } from "../tax/nigeria2026.js";
import { DEDUCTION_FIELDS, RENT_RELIEF_CAP_NGN, type Deductions, type TaxEstimate } from "../tax/deductions.js";
import { MIN_SWEEP_USDT, SWEEP_GAS_RESERVE_USDT } from "../engine/engine.js";
import type { Conversion, Sweep } from "../store.js";
import { usd, type PotRecords } from "./records.js";
import type { TrackState } from "../plan.js";
import { SUGGESTED, type Answer } from "../ask.js";

export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const CELOSCAN = "https://celoscan.io";
const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;
const cngn = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} cNGN`;
const short = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
const addrLink = (a: string) => `<a class="mono" href="${CELOSCAN}/address/${esc(a)}" rel="noopener">${esc(short(a))}</a>`;
const txLink = (label: string, h?: string) =>
  h && h.startsWith("0x") ? `<a href="${CELOSCAN}/tx/${esc(h)}" rel="noopener">${esc(label)}</a>` : "";
const when = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";
const MIN_PAYMENT = usd(MIN_SWEEP_USDT + SWEEP_GAS_RESERVE_USDT);

const CSS = `
:root{--ink:#14211b;--muted:#5b6b63;--line:#dfe6e1;--bg:#f6f8f6;--card:#fff;--green:#0b7a4b;--green-soft:#e5f3ec;--warn:#8a5a00;--warn-soft:#fff6e0;--bad:#a32020}
*{box-sizing:border-box}body{margin:0;font:16px/1.55 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}
a{color:var(--green)}.wrap{max-width:860px;margin:0 auto;padding:24px 20px 64px}
header{display:flex;align-items:center;justify-content:space-between;margin-bottom:28px}
.brand{font-weight:800;font-size:20px;text-decoration:none;color:var(--ink)}.brand span{color:var(--green)}
h1{font-size:30px;line-height:1.2;margin:0 0 10px}h2{font-size:19px;margin:0 0 14px}
.lede{color:var(--muted);font-size:18px;margin:0 0 26px}
.card{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:22px;margin-bottom:18px}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:12px;margin-bottom:18px}
.step{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:16px;font-size:14px}.step b{display:block;font-size:15px;margin-bottom:4px}
label{display:block;font-weight:600;margin:14px 0 4px}label small{font-weight:400;color:var(--muted)}
input{width:100%;padding:11px 12px;border:1px solid #c9d4cd;border-radius:8px;font:inherit}input:focus{outline:2px solid var(--green);border-color:var(--green)}
button{margin-top:18px;background:var(--green);color:#fff;border:0;border-radius:8px;padding:12px 20px;font:inherit;font-weight:700;cursor:pointer}
.err{background:#fdeaea;color:var(--bad);border-radius:8px;padding:10px 12px;margin-bottom:6px}
.notice{background:var(--warn-soft);color:var(--warn);border-radius:10px;padding:14px 16px;font-size:14px}.notice p{margin:4px 0}
.ok{background:var(--green-soft);border:1px solid #bfe1cf;border-radius:12px;padding:18px;margin-bottom:18px}
.deposit{font:600 15px/1.4 ui-monospace,SFMono-Regular,Menlo,monospace;word-break:break-all;background:#fff;border:1px dashed var(--green);border-radius:8px;padding:12px;margin:8px 0}
.mono{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:14px;overflow-wrap:anywhere;word-break:break-all}
.stats{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin-bottom:18px}
.stat{background:var(--card);border:1px solid var(--line);border-radius:12px;padding:14px}.stat .k{color:var(--muted);font-size:13px}.stat .v{font-size:20px;font-weight:700}
.bar{height:10px;background:#e8ede9;border-radius:6px;overflow:hidden;margin:10px 0 6px}.bar i{display:block;height:100%;background:var(--green)}
table{width:100%;border-collapse:collapse;font-size:14px}th,td{text-align:left;padding:9px 6px;border-bottom:1px solid var(--line);vertical-align:top}th{color:var(--muted);font-weight:600}
.pill{display:inline-block;border-radius:20px;padding:1px 9px;font-size:12px;font-weight:600;background:#eef1ef}.pill.done{background:var(--green-soft);color:var(--green)}.pill.failed{background:#fdeaea;color:var(--bad)}.pill.wait{background:var(--warn-soft);color:var(--warn)}
.muted{color:var(--muted)}footer{margin-top:30px;color:var(--muted);font-size:13px}
details{margin-top:16px;border:1px solid var(--line);border-radius:10px;padding:10px 14px}summary{cursor:pointer;font-weight:600}
.grid2{display:grid;grid-template-columns:1fr 1fr;gap:0 14px}
.track{border-radius:12px;padding:18px;margin-bottom:18px;border:1px solid}.track h2{margin-bottom:6px}
.track.ok{background:var(--green-soft);border-color:#bfe1cf}.track.behind{background:var(--warn-soft);border-color:#f0d9a0}
.track.ok h2{color:var(--green)}.track.behind h2{color:var(--warn)}
.num{text-align:right;font-variant-numeric:tabular-nums}tr.total td{font-weight:700;border-top:2px solid var(--line)}
.cta{display:inline-block;margin-top:14px;background:var(--green);color:#fff;border-radius:8px;padding:12px 20px;font-weight:700;text-decoration:none}
@media(max-width:700px){.grid2{grid-template-columns:1fr}}
@media(max-width:700px){.steps,.stats{grid-template-columns:1fr 1fr}h1{font-size:25px}}
`;

function layout(title: string, body: string, scripts: string[] = []): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style></head><body><div class="wrap">
<header><a class="brand" href="/">Tax<span>Pot</span></a><span><a href="/calculator">Tax calculator</a> · <a href="/dashboard">My pots</a> · <a href="https://github.com/lahdlahd/taxpot" rel="noopener">Source</a></span></header>
${body}
<footer>TaxPot runs on Celo mainnet. Payments are split by an agent; tax is converted to cNGN on Textile FX. Every transaction is public on <a href="${CELOSCAN}">Celoscan</a>.</footer>
</div>${scripts.map((src) => `<script src="${esc(src)}"></script>`).join("")}</body></html>`;
}

const NOTICES = `<div class="notice">
<p><b>Not tax advice.</b> TaxPot estimates Nigerian personal income tax under the Nigeria Tax Act 2025 from your projected yearly income and the deductions you enter. It doesn't check your documents or file anything. Check your position with a tax professional.</p>
<p><b>TaxPot briefly holds your money.</b> Payments land at a deposit address the agent controls, then go out within a minute or so: the rest to your main wallet in USD₮, the tax share to your tax-pot wallet in cNGN. This is a hackathon build. Only send amounts you're comfortable testing with.</p>
<p><b>USD₮ on Celo only.</b> Send at least ${dollars(MIN_PAYMENT)} per payment. Other tokens or networks sent to a deposit address aren't processed.</p>
</div>`;

export type FormValues = {
  label?: string;
  income?: string;
  main?: string;
  tax?: string;
} & { [K in keyof Deductions]?: string };

/** The optional deductions inputs, shared by the setup form and the calculator. */
function deductionInputs(values: FormValues, open: boolean): string {
  const fields = DEDUCTION_FIELDS.map(
    (f) => `<div><label for="${f.key}">${esc(f.label)} <small>(${esc(f.hint)})</small></label>
<input id="${f.key}" name="${f.key}" inputmode="numeric" value="${esc(values[f.key])}" placeholder="0"></div>`,
  ).join("");
  return `<details${open ? " open" : ""}><summary>Deductions (optional): rent, pension, health insurance, work expenses</summary>
<p class="muted" style="font-size:14px;margin:8px 0 0">Under the Nigeria Tax Act 2025 these come off your income before tax. Enter yearly amounts in naira. Keep receipts: the law requires documents for every deduction.</p>
<div class="grid2">${fields}</div></details>`;
}

/** Income, deductions, chargeable income and tax, band by band. */
function estimateTables(e: TaxEstimate): string {
  const ded = e.lines.length
    ? e.lines
        .map((l) => `<tr><td>${esc(l.label)}${l.key === "rentPaidNgn" ? ` <span class="muted">(20% of ${naira(l.enteredNgn)}, max ${naira(RENT_RELIEF_CAP_NGN)})</span>` : ""}</td><td class="num">−${naira(l.claimedNgn)}</td></tr>`)
        .join("")
    : `<tr><td class="muted">No deductions entered</td><td class="num">₦0</td></tr>`;
  const bands = e.bands
    .filter((b) => b.taxedNgn > 0 || b.fromNgn === 0)
    .map(
      (b) =>
        `<tr><td>${b.toNgn === Infinity ? `Above ${naira(b.fromNgn)}` : `${naira(b.fromNgn)} – ${naira(b.toNgn)}`}</td><td class="num">${(b.rate * 100).toFixed(0)}%</td><td class="num">${naira(b.taxedNgn)}</td><td class="num">${naira(b.taxNgn)}</td></tr>`,
    )
    .join("");
  return `<table><tbody>
<tr><td>Projected yearly income</td><td class="num">${naira(e.grossNgn)}</td></tr>${ded}
<tr class="total"><td>Chargeable income</td><td class="num">${naira(e.chargeableNgn)}</td></tr></tbody></table>
<h2 style="margin-top:18px">Tax, band by band</h2>
<table><thead><tr><th>Band</th><th class="num">Rate</th><th class="num">Taxed</th><th class="num">Tax</th></tr></thead><tbody>${bands}
<tr class="total"><td>Total tax for the year</td><td></td><td></td><td class="num">${naira(e.annualTaxNgn)}</td></tr></tbody></table>`;
}

export function homePage(values: FormValues = {}, error?: string): string {
  const bands = BANDS_2026.map((b, i) => {
    const from = BANDS_2026.slice(0, i).reduce((s, x) => s + x.width, 0);
    return `${(b.rate * 100).toFixed(0)}% ${b.width === Infinity ? `above ${naira(from)}` : `on ${naira(from)}–${naira(from + b.width)}`}`;
  }).join(" · ");
  return layout(
    "TaxPot: save your tax in naira, automatically",
    `<h1>Get paid in USD₮. Your tax saves itself in naira.</h1>
<p class="lede">Others tell you what to save; TaxPot saves it automatically, in naira, the moment you're paid.</p>
<div class="steps">
<div class="step"><b>1. Create a pot</b>Your projected yearly income sets your effective tax rate.</div>
<div class="step"><b>2. Get paid to your deposit address</b>Clients or payout agents send USD₮ on Celo.</div>
<div class="step"><b>3. It splits itself</b>The rest goes to your wallet; the tax share is converted to cNGN and parked in your tax pot.</div>
</div>
<div class="card"><h2>Create your TaxPot</h2>
${error ? `<div class="err">${esc(error)}</div>` : ""}
<form method="post" action="/pots">
<label for="label">Name <small>(shown on your records page)</small></label>
<input id="label" name="label" maxlength="40" required value="${esc(values.label)}" placeholder="Amaka design work">
<label for="income">Projected yearly income in naira <small>(sets the rate; you can make a new pot if it changes)</small></label>
<input id="income" name="income" inputmode="numeric" required value="${esc(values.income)}" placeholder="5000000">
<label for="main">Main wallet <small>(receives the rest, in USD₮)</small></label>
<input id="main" name="main" class="mono" required value="${esc(values.main)}" placeholder="0x…">
<label for="tax">Tax-pot wallet <small>(receives the tax share, in cNGN; use a separate wallet)</small></label>
<input id="tax" name="tax" class="mono" required value="${esc(values.tax)}" placeholder="0x…">
${deductionInputs(values, DEDUCTION_FIELDS.some((f) => values[f.key]))}
<button type="submit">Create my pot</button>
</form>
<p class="muted" style="font-size:13px;margin-top:14px">2026 bands: ${esc(bands)}. <a href="/calculator">Work out your tax first</a>.</p>
</div>
${NOTICES}`,
  );
}

function statusPill(status: string): string {
  const cls = status === "done" ? "done" : status === "failed" ? "failed" : status === "no_quote" ? "wait" : "";
  const text = { done: "done", failed: "failed", no_quote: "waiting for a quote" }[status] ?? "in progress";
  return `<span class="pill ${cls}">${esc(text)}</span>`;
}

const INVOICE_PILL: Record<string, [string, string]> = {
  unpaid: ["", "Unpaid"],
  part_paid: ["wait", "Part-paid"],
  paid: ["done", "Paid"],
  overpaid: ["done", "Overpaid"],
  cancelled: ["failed", "Cancelled"],
};
const invoicePill = (status: string) => {
  const [cls, label] = INVOICE_PILL[status] ?? ["", status];
  return `<span class="pill ${cls}">${esc(label)}</span>`;
};

function paymentRow(s: Sweep, r?: PotRecords): string {
  const inv = s.invoiceId ? r?.invoices.find((i) => i.id === s.invoiceId) : undefined;
  const from = inv ? `<br><span class="muted" style="font-size:13px">${esc(inv.clientName)}: ${esc(inv.description)}</span>` : "";
  const links = [txLink("received", s.sweepTx), txLink("to wallet", s.forwardTx)].filter(Boolean).join(" · ");
  return `<tr><td>${esc(when(s.createdAt))}${from}</td><td>${dollars(usd(s.sweptUsdt))}</td><td>${dollars(usd(s.forwardUsdt))}</td><td>${dollars(usd(s.taxUsdt))}</td><td>${statusPill(s.status)}</td><td>${links || '<span class="muted">—</span>'}</td></tr>`;
}

function conversionRow(c: Conversion): string {
  const links = [txLink("swap", c.swapTx), txLink("to tax pot", c.payTx)].filter(Boolean).join(" · ");
  const rate = c.ngnPerUsd ? `${naira(c.ngnPerUsd)}/$` : "—";
  return `<tr><td>${esc(when(c.createdAt))}</td><td>${dollars(usd(c.sellUsdt))}</td><td>${c.cngnOut ? cngn(usd(c.cngnOut)) : "—"}</td><td>${esc(rate)}</td><td>${statusPill(c.status)}${c.status === "no_quote" ? ' <span class="muted">retries automatically</span>' : ""}</td><td>${links || '<span class="muted">—</span>'}</td></tr>`;
}

/** "Am I on track?": plain words, in naira where a rate is known. */
function trackCard(r: PotRecords): string {
  const t = r.track;
  const amount = (abs: number, ngn: number | null) => (ngn !== null ? naira(Math.abs(ngn)) : dollars(Math.abs(abs)));
  const yearLine = r.year.projectedTaxNgn > 0 ? ` Estimated tax for 2026: ${naira(r.year.projectedTaxNgn)}. Saved so far: ${naira(r.year.savedNgn)}.` : "";
  switch (t.state) {
    case "behind":
      return `<div class="track behind"><h2>You're behind by ${amount(t.gapUsd, t.gapNgn)}</h2><p style="margin:0">Your plan changed after some payments came in (higher income, fewer deductions or another agent). TaxPot will save a little more from your next payments, at most half again of the usual share, until you're level.${yearLine}</p></div>`;
    case "ahead":
      return `<div class="track ok"><h2>You're ahead by ${amount(t.gapUsd, t.gapNgn)}</h2><p style="margin:0">You've set aside more than your current plan needs. TaxPot will save less from your next payments until you're level; what's saved stays in your tax pot.${yearLine}</p></div>`;
    case "no_tax":
      return `<div class="track ok"><h2>No tax due at this income</h2><p style="margin:0">After deductions your income is inside the ₦800,000 tax-free band, so TaxPot forwards everything.</p></div>`;
    case "no_payments":
      return `<div class="track ok"><h2>Ready for your first payment</h2><p style="margin:0">TaxPot will save ${r.ratePct.toFixed(1)}% of each payment.${yearLine}</p></div>`;
    default:
      return `<div class="track ok"><h2>You're on track</h2><p style="margin:0">Everything you've been paid so far has its tax set aside.${yearLine}</p></div>`;
  }
}

/** Calculator link prefilled with this pot's numbers. */
function calcQuery(r: PotRecords): string {
  const q = new URLSearchParams({ income: String(r.plan.grossNgn) });
  for (const l of r.plan.lines) q.set(l.key, String(l.enteredNgn));
  return esc(q.toString());
}

export function potPage(r: PotRecords, justCreated: boolean, owner = false): string {
  const { pot, year } = r;
  const pct = Math.min(100, Math.round(year.progress * 100));
  const created = justCreated
    ? `<div class="ok"><h2>Your pot is ready</h2><p>Send <b>USD₮ on Celo</b> to this deposit address (at least ${dollars(MIN_PAYMENT)}). Give it to clients or payout agents as your payment address.</p>
<div class="deposit">${esc(pot.depositAddress)}</div>
<p class="muted" style="margin:0">Bookmark this page. It's the only link to your records.</p></div>`
    : "";
  const taxFree = r.ratePct === 0;
  return layout(
    `${pot.label} · TaxPot records`,
    `${created}
<h1>${esc(pot.label)}</h1>${owner ? `<p style="margin:-4px 0 12px"><a href="/dashboard#${esc(pot.id)}">Update income and deductions</a></p>` : ""}
<p class="lede">${
    r.verifiedPerson
      ? `This income stream: ${naira(pot.projectedIncomeNgn)} a year. Self-verified person with ${r.verifiedPerson.agents} agent${r.verifiedPerson.agents === 1 ? "" : "s"}, combined projected income ${naira(r.rateIncomeNgn)}`
      : `Projected income ${naira(pot.projectedIncomeNgn)} a year`
  }${r.plan.deductionsNgn > 0 ? `, less ${naira(r.plan.deductionsNgn)} in deductions` : ""} → TaxPot saves <b>${r.ratePct.toFixed(1)}%</b> of each payment${taxFree ? " (inside the ₦800,000 tax-free band, so nothing is held back)" : ""}.</p>
${trackCard(r)}
${
  r.verifiedPerson
    ? `<div class="card"><h2>One tax year per person</h2><p style="margin:0 0 8px">This pot was created by a <b>Self Agent ID</b>-verified agent. Every agent the same person registers shares one ledger, so the ₦800,000 tax-free band is used once, on their combined income.</p><table><thead><tr><th>Self agent</th><th>Income stream</th><th>Pot</th></tr></thead><tbody>${r.verifiedPerson.streams
        .map((x) => `<tr><td><a href="https://agent-api.self.xyz/api/agent/info/42220/${esc(x.agentId)}" rel="noopener">#${esc(x.agentId)}</a></td><td>${naira(x.incomeNgn)}</td><td>${x.potId === pot.id ? "this pot" : "another pot"}</td></tr>`)
        .join("")}</tbody></table></div>`
    : ""
}
<div class="card">
<p style="margin:0 0 6px"><b>Deposit address</b> <span class="muted">(send USD₮ on Celo)</span></p><div class="deposit">${esc(pot.depositAddress)}</div>
<p style="margin:8px 0 0">Main wallet ${addrLink(pot.mainWallet)} · Tax-pot wallet ${addrLink(pot.taxWallet)} · Deposit ${addrLink(pot.depositAddress)}</p>
</div>
<div class="stats">
<div class="stat"><div class="k">Received</div><div class="v">${dollars(year.receivedUsd)}</div></div>
<div class="stat"><div class="k">Sent to main wallet</div><div class="v">${dollars(usd(pot.totals.forwardedUsdt))}</div></div>
<div class="stat"><div class="k">Tax saved</div><div class="v">${cngn(year.savedNgn)}</div></div>
<div class="stat"><div class="k">Tax waiting to convert</div><div class="v">${dollars(year.pendingUsd)}</div></div>
</div>
<div class="card"><h2>Your 2026 tax year</h2>
${
  year.projectedTaxNgn > 0
    ? `<p style="margin:0">Estimated tax for 2026: <b>${naira(year.projectedTaxNgn)}</b>. Saved so far: <b>${naira(year.savedNgn)}</b> (${pct}%).</p><div class="bar"><i style="width:${pct}%"></i></div>`
    : `<p style="margin:0">At this income, after deductions, no tax is due, so nothing is held back.</p>`
}
<p class="muted" style="margin:8px 0 0">Small tax shares are held until they reach $1.20, then converted to cNGN in one go. Saved includes tax waiting to convert.</p>
<details><summary>How your rate is worked out</summary>${estimateTables(r.plan)}
<p class="muted" style="font-size:13px;margin:10px 0 0">${r.plan.personal ? "Income and deductions are this person's, across all their Self-verified agents. " : ""}TaxPot saves ${r.ratePct.toFixed(1)}% of each payment: ${naira(r.plan.annualTaxNgn)} ÷ ${naira(r.plan.grossNgn)}. <a href="/calculator?${calcQuery(r)}">Try other numbers in the calculator</a>.</p></details>
</div>
${askCard(r.pot.id)}
<div class="card"><h2>Payments</h2>
${
  r.payments.length
    ? `<table><thead><tr><th>When</th><th>Received</th><th>To main wallet</th><th>Tax share</th><th>Status</th><th>Proof</th></tr></thead><tbody>${r.payments.map((s) => paymentRow(s, r)).join("")}</tbody></table>`
    : `<p class="muted" style="margin:0">No payments yet. Send USD₮ on Celo to the deposit address above; it shows here within about a minute.</p>`
}
</div>
<div class="card"><h2>Tax converted to naira</h2>
${
  r.conversions.length
    ? `<table><thead><tr><th>When</th><th>USD₮ sold</th><th>cNGN saved</th><th>Rate</th><th>Status</th><th>Proof</th></tr></thead><tbody>${r.conversions.map(conversionRow).join("")}</tbody></table>`
    : `<p class="muted" style="margin:0">No conversions yet.</p>`
}
</div>
<p class="muted" style="font-size:13px">Anyone with this link can see these records. Everything on it is already public on Celo.</p>
${NOTICES}`,
  );
}

export function notFoundPage(): string {
  return layout("Not found · TaxPot", `<h1>Not found</h1><p class="lede">There's no TaxPot page here. <a href="/">Create a pot</a>.</p>`);
}

export function messagePage(title: string, msg: string): string {
  return layout(`${title} · TaxPot`, `<h1>${esc(title)}</h1><p class="lede">${esc(msg)}</p><p><a href="/">Back</a></p>`);
}

/** Exposed for tests: the rate the setup page promises for an income. */
export const promisedRatePct = (income: number) => effectiveRate(income) * 100;

/** Free public tax calculator: band-by-band 2026 tax after deductions. */
export function calculatorPage(values: FormValues, result: TaxEstimate | null, error?: string): string {
  const startQuery = new URLSearchParams();
  if (values.income) startQuery.set("income", values.income);
  for (const f of DEDUCTION_FIELDS) if (values[f.key]) startQuery.set(f.key, values[f.key]!);
  const monthly = result ? result.annualTaxNgn / 12 : 0;
  return layout(
    "Nigeria 2026 income tax calculator · TaxPot",
    `<h1>How much tax will you pay in 2026?</h1>
<p class="lede">Free calculator for the Nigeria Tax Act 2025: enter your yearly income and any deductions, and see your tax band by band. No sign-up, no wallet.</p>
<div class="card">
${error ? `<div class="err">${esc(error)}</div>` : ""}
<form method="get" action="/calculator">
<label for="income">Yearly income in naira <small>(before tax; for freelancers, what clients pay you)</small></label>
<input id="income" name="income" inputmode="numeric" required value="${esc(values.income)}" placeholder="5000000">
${deductionInputs(values, DEDUCTION_FIELDS.some((f) => values[f.key]))}
<button type="submit">Work out my tax</button>
</form></div>
${
  result
    ? `<div class="track ok"><h2>${result.annualTaxNgn > 0 ? `Your 2026 tax: ${naira(result.annualTaxNgn)}` : "No tax due"}</h2><p style="margin:0">${
        result.annualTaxNgn > 0
          ? `That's ${(result.rateOnGross * 100).toFixed(1)}% of your income, or about ${naira(monthly)} a month. TaxPot would save ${(result.rateOnGross * 100).toFixed(1)}% of every payment for you, in naira, the moment you're paid.`
          : "After deductions your income is inside the ₦800,000 tax-free band."
      }</p><a class="cta" href="/?${esc(startQuery.toString())}">Start your TaxPot</a></div>
<div class="card"><h2>Your income after deductions</h2>${estimateTables(result)}</div>`
    : ""
}
<div class="notice"><p><b>Estimates only, not tax advice.</b> Bands and deductions follow the Nigeria Tax Act 2025 (effective 1 January 2026): 0% on the first ₦800,000 of chargeable income, then 15%, 18%, 21%, 23% and 25%. Rent relief is 20% of rent paid, up to ₦500,000. Work expenses count only for non-salary income and must be wholly for earning it. Keep documents for every deduction.</p></div>`,
  );
}

/** Wallet sign-in. `enabled` is false when the host has no SESSION_SECRET. */
export function signinPage(enabled: boolean, next = "/dashboard"): string {
  return layout(
    "Sign in · TaxPot",
    `<h1>Sign in with your wallet</h1>
<p class="lede">Use the wallet that receives your payments (your pot's main wallet). You'll see every pot paid to it, on any phone or computer.</p>
<div class="card">
${
  enabled
    ? `<button id="signin" type="button" data-next="${esc(next)}">Sign in with wallet</button>
<p id="signin-msg" class="muted" style="margin:12px 0 0">Your wallet will ask you to sign a short message. It's free and sends no transaction.</p>`
    : `<p class="err" style="margin:0">Sign-in isn't switched on for this site yet.</p>`
}
</div>
<div class="notice"><p><b>On a phone?</b> Open this page in your wallet app's browser (Zerion, MetaMask and others). <b>On a computer?</b> Use a wallet browser extension such as MetaMask.</p>
<p><b>Your wallet may warn about this site.</b> Many wallets flag any site they haven't reviewed yet. Connecting only shares your address. The message to sign starts with this site's name, says "This is free and sends no transaction" and shows Chain ID 42220 (Celo). TaxPot never asks for your recovery phrase or for a transaction to sign in.</p>
<p><b>Lost your records link?</b> Signing in with the main wallet brings back every pot paid to it.</p></div>`,
    enabled ? ["/static/signin.js"] : [],
  );
}

export interface DashboardPot {
  records: PotRecords;
}

const TRACK_PILL: Record<TrackState, [string, string]> = {
  on_track: ["done", "On track"],
  ahead: ["done", "Ahead"],
  behind: ["wait", "Behind"],
  no_tax: ["done", "No tax due"],
  no_payments: ["", "No payments yet"],
};

function editForm(r: PotRecords): string {
  const values: FormValues = { income: String(r.pot.projectedIncomeNgn) };
  for (const l of r.plan.lines) values[l.key] = String(l.enteredNgn);
  return `<details><summary>Update income and deductions</summary>
<form method="post" action="/dashboard/pots/${esc(r.pot.id)}">
<label for="income-${esc(r.pot.id)}">Projected yearly income in naira <small>(total before deductions${r.plan.personal ? "; this agent's income stream" : ""}. Rent, pension and expenses go in the section below.)</small></label>
<input id="income-${esc(r.pot.id)}" name="income" inputmode="numeric" required value="${esc(values.income)}">
${deductionInputs(values, true)}
<p class="muted" style="font-size:13px;margin:10px 0 0">Now: ${naira(r.plan.grossNgn)} income − ${naira(r.plan.deductionsNgn)} deductions = ${naira(r.plan.chargeableNgn)} chargeable → ${naira(r.plan.annualTaxNgn)} tax, so ${r.ratePct.toFixed(1)}% of each payment. <a href="/calculator?${calcQuery(r)}">Try numbers in the calculator first</a>.</p>
<p class="muted" style="font-size:13px;margin:6px 0 0">Changes apply to your next payments. If you've saved too little or too much so far, TaxPot catches up gradually. Wallets can't be changed here.</p>
<button type="submit">Save changes</button>
</form></details>`;
}

function invoicesBlock(r: PotRecords): string {
  const rows = r.invoices
    .map(
      (i) => `<tr><td>${esc(i.clientName)}<br><span class="muted" style="font-size:13px">${esc(i.description)}</span></td><td class="num">${dollars(i.amountUsd)}</td><td class="num">${dollars(i.receivedUsd)}</td><td>${invoicePill(i.status)}</td>
<td><a href="/i/${esc(i.id)}">Client link</a>${i.status === "unpaid" ? ` <form method="post" action="/dashboard/invoices/${esc(i.id)}/cancel" style="display:inline"><button type="submit" style="margin:0;padding:2px 8px;font-size:12px;background:#5b6b63">Cancel</button></form>` : ""}</td></tr>`,
    )
    .join("");
  return `<details${r.invoices.length ? " open" : ""}><summary>Invoices (${r.invoices.length})</summary>
${rows ? `<table style="margin-top:8px"><thead><tr><th>Client and job</th><th class="num">Amount</th><th class="num">Received</th><th>Status</th><th></th></tr></thead><tbody>${rows}</tbody></table>` : ""}
<form method="post" action="/dashboard/pots/${esc(r.pot.id)}/invoices" style="margin-top:10px">
<div class="grid2">
<div><label for="cn-${esc(r.pot.id)}">Client name</label><input id="cn-${esc(r.pot.id)}" name="clientName" maxlength="60" required placeholder="Bola Studios"></div>
<div><label for="am-${esc(r.pot.id)}">Amount in USD₮</label><input id="am-${esc(r.pot.id)}" name="amount" inputmode="decimal" required placeholder="150"></div>
<div><label for="ds-${esc(r.pot.id)}">Job</label><input id="ds-${esc(r.pot.id)}" name="description" maxlength="140" required placeholder="Logo design, 3 concepts"></div>
<div><label for="dd-${esc(r.pot.id)}">Due date <small>(optional)</small></label><input id="dd-${esc(r.pot.id)}" name="dueDate" type="date"></div>
</div>
<p class="muted" style="font-size:13px;margin:10px 0 0">Each invoice gets its own payment address. When the client pays, TaxPot saves your tax exactly as for this pot, and your records show the client and job.</p>
<button type="submit">Create invoice link</button>
</form></details>`;
}

export function dashboardPage(address: string, pots: PotRecords[], notice?: { ok: boolean; text: string }): string {
  const totalReceived = pots.reduce((s, r) => s + r.year.receivedUsd, 0);
  const totalSaved = pots.reduce((s, r) => s + usd(r.pot.totals.cngnSaved), 0);
  const cards = pots
    .map((r) => {
      const [cls, label] = TRACK_PILL[r.track.state];
      return `<div class="card" id="${esc(r.pot.id)}">
<h2 style="display:flex;justify-content:space-between;gap:10px"><span>${esc(r.pot.label)}</span><span class="pill ${cls}">${esc(label)}</span></h2>
<p style="margin:0">Saves <b>${r.ratePct.toFixed(1)}%</b> of each payment · received ${dollars(r.year.receivedUsd)} · tax saved ${cngn(usd(r.pot.totals.cngnSaved))}${r.plan.deductionsNgn > 0 ? ` · deductions ${naira(r.plan.deductionsNgn)}` : ""}</p>
<p class="muted" style="margin:6px 0 0">Deposit <span class="mono">${esc(r.pot.depositAddress)}</span> · <a href="/pot/${esc(r.pot.id)}">Records</a> · <a href="/pot/${esc(r.pot.id)}/ask">Ask TaxPot</a> · 2026 report: <a href="/dashboard/report.pdf?pot=${esc(r.pot.id)}">PDF</a> · <a href="/dashboard/report.csv?pot=${esc(r.pot.id)}">CSV</a></p>
${invoicesBlock(r)}
${editForm(r)}
</div>`;
    })
    .join("");
  return layout(
    "My pots · TaxPot",
    `<h1>My pots</h1>
<p class="lede">Signed in as <span class="mono">${esc(address)}</span>. Every pot paid to this wallet is here.</p>
${notice ? `<div class="${notice.ok ? "ok" : "err"}" style="margin-bottom:18px">${esc(notice.text)}</div>` : ""}
${
  pots.length
    ? `<div class="stats" style="grid-template-columns:repeat(3,1fr)">
<div class="stat"><div class="k">Pots</div><div class="v">${pots.length}</div></div>
<div class="stat"><div class="k">Received</div><div class="v">${dollars(totalReceived)}</div></div>
<div class="stat"><div class="k">Tax saved</div><div class="v">${cngn(totalSaved)}</div></div></div>
<p style="margin:-6px 0 18px"><b>Year-end tax report, all pots:</b> <a href="/dashboard/report.pdf?pot=all">PDF</a> · <a href="/dashboard/report.csv?pot=all">CSV</a> <span class="muted">(every payment, client, rate and Celoscan proof; a savings record, not a tax filing)</span></p>${cards}`
    : `<div class="card"><p style="margin:0">No pots pay this wallet yet.</p></div>`
}
<p><a class="cta" href="/?main=${esc(address)}">Create a new pot</a></p>
<form method="post" action="/auth/signout"><button type="submit" style="background:#5b6b63">Sign out</button></form>`,
  );
}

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
  return layout(
    `Invoice for ${v.clientName} · TaxPot`,
    `<p class="muted" style="margin:0 0 6px">Invoice from <b>${esc(v.from)}</b></p>
<h1>${esc(v.description)}</h1>
<p class="lede">For ${esc(v.clientName)}${v.dueDate ? ` · due ${esc(v.dueDate)}` : ""} ${invoicePill(v.status)}</p>
<div class="stats" style="grid-template-columns:repeat(3,1fr)">
<div class="stat"><div class="k">Amount</div><div class="v">${dollars(v.amountUsd)}</div></div>
<div class="stat"><div class="k">Received</div><div class="v">${dollars(v.receivedUsd)}</div></div>
<div class="stat"><div class="k">Left to pay</div><div class="v">${dollars(left)}</div></div>
</div>
${
  paid
    ? `<div class="ok"><h2>Paid, thank you</h2><p style="margin:0">This invoice has been paid in full.</p></div>`
    : v.status === "cancelled"
      ? `<div class="err">This invoice was cancelled. Please don't pay it.</div>`
      : `<div class="card"><h2>Pay ${dollars(left)} in USD₮ on Celo</h2>
<div style="display:flex;gap:20px;flex-wrap:wrap;align-items:center">
<div style="width:200px;height:200px;background:#fff;border:1px solid var(--line);border-radius:10px;padding:8px">${v.qrSvg}</div>
<div style="flex:1;min-width:240px">
<p style="margin:0 0 6px"><b>Send to this address</b> <span class="muted">(USD₮ on Celo only)</span></p>
<div class="deposit" id="pay-address">${esc(v.depositAddress)}</div>
<button type="button" id="copy-address" style="margin-top:8px">Copy address</button>
<p style="margin:10px 0 0"><span class="muted">On a phone: scan the QR code or</span> <a href="${esc(v.paymentUri)}">open in wallet app</a><span class="muted">. Most Celo wallets then fill in the amount.</span></p>
</div></div>
<p class="muted" style="font-size:13px;margin:14px 0 0">Send USD₮ on the Celo network only. Other tokens or networks sent here aren't processed. You can pay in parts; this page updates within about a minute.</p></div>`
}
<p class="muted" style="font-size:13px">This invoice is handled by TaxPot. When it's paid, TaxPot sets aside the payee's estimated Nigerian income tax in naira automatically and sends them the rest.</p>`,
    paid || v.status === "cancelled" ? [] : ["/static/invoice.js"],
  );
}

function askBox(potId: string, q = ""): string {
  return `<form method="get" action="/pot/${esc(potId)}/ask" style="display:flex;gap:8px;flex-wrap:wrap">
<input name="q" maxlength="300" required value="${esc(q)}" placeholder="e.g. Can I claim my rent of ₦1.2m?" style="flex:1;min-width:220px">
<button type="submit" style="margin:0">Ask</button></form>
<p class="muted" style="font-size:13px;margin:8px 0 0">${SUGGESTED.map((s) => `<a href="/pot/${esc(potId)}/ask?q=${encodeURIComponent(s)}">${esc(s)}</a>`).join(" · ")}</p>`;
}

export function askCard(potId: string): string {
  return `<div class="card"><h2>Ask TaxPot</h2>${askBox(potId)}<p class="muted" style="font-size:12px;margin:8px 0 0">Answers come from this pot's records and the 2026 rules. Estimates only, not tax advice.</p></div>`;
}

export interface AiView {
  /** "owner": show the AI button; "signin": tell them to sign in; "off": AI not configured. */
  mode: "owner" | "signin" | "off";
  answer?: { paragraphs: string[]; paymentTx?: string };
  error?: string;
}

function aiBlock(r: PotRecords, question: string, ai: AiView): string {
  if (ai.answer) {
    return `<div class="card"><h2>AI answer</h2>${ai.answer.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
<p class="muted" style="font-size:13px;margin:0">Answered by an AI model bought through buy on Celo for $0.01, paid by TaxPot over x402${ai.answer.paymentTx ? ` (<a href="https://celoscan.io/tx/${esc(ai.answer.paymentTx)}" rel="noopener">payment</a>)` : ""}. It sees this pot's summary and the 2026 rules only.</p></div>`;
  }
  if (ai.error) return `<div class="err" style="margin-bottom:18px">${esc(ai.error)}</div>`;
  if (ai.mode === "owner") {
    return `<form method="post" action="/pot/${esc(r.pot.id)}/ask-ai" style="margin:-6px 0 18px"><input type="hidden" name="q" value="${esc(question)}">
<button type="submit" style="margin:0">Ask the AI instead</button> <span class="muted" style="font-size:13px">TaxPot pays $0.01 for it on Celo, over x402. Up to 10 a day.</span></form>`;
  }
  if (ai.mode === "signin") return `<p class="muted" style="font-size:13px;margin:-6px 0 18px">Owners can also ask an AI anything about their pot: <a href="/signin">sign in with the main wallet</a>.</p>`;
  return "";
}

export function askPage(r: PotRecords, question: string, a: Answer, ai: AiView = { mode: "off" }): string {
  return layout(
    `Ask TaxPot · ${r.pot.label}`,
    `<p class="muted" style="margin:0 0 6px"><a href="/pot/${esc(r.pot.id)}">${esc(r.pot.label)}</a></p>
<h1>Ask TaxPot</h1>
<div class="card">${askBox(r.pot.id, question)}</div>
<div class="card"><p class="muted" style="margin:0 0 8px">You asked: <b>${esc(question)}</b></p>
${a.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}
${a.links.length ? `<p style="margin:0">${a.links.map((l) => `<a href="${esc(l.href)}"${l.href.startsWith("http") ? ' rel="noopener"' : ""}>${esc(l.label)}</a>`).join(" · ")}</p>` : ""}
</div>
${aiBlock(r, question, ai)}
<div class="notice"><p><b>Estimates only, not tax advice.</b> Answers use this pot's records and the Nigeria Tax Act 2025 as TaxPot applies it. They don't know about income paid outside TaxPot. Check your position with a tax professional.</p></div>`,
  );
}
