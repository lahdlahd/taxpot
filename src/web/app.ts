/**
 * The signed-in app: shell (top bar with wallet menu, sidebar, phone drawer + bottom bar) and one
 * page per feature. Server-rendered; forms post to the same endpoints as before.
 */
import { DEDUCTION_FIELDS } from "../tax/deductions.js";
import { SUGGESTED, type Answer } from "../ask.js";
import type { Conversion, Sweep } from "../store.js";
import { usd, type PotRecords } from "./records.js";
import {
  CELOSCAN, LOGO, REPO, TOAST, addr, addrBox, badge, callout, cngn, day, dollars, dollars2, emptyState, esc, icon, naira, progress, proof, shell, shortAddr, stat,
  type IconName,
} from "./ui.js";
import {
  NOTICES, TRACK_BADGE, calcQuery, conversionsTable, deductionInputs, estimateTables, invoiceBadge, paymentsTable, potFormFields, type FormValues,
} from "./html.js";

export type AppPage = "dashboard" | "pots" | "payments" | "invoices" | "deductions" | "ask" | "report" | "calculator" | "help" | "new" | "connect";

const NAV: { id: AppPage; href: string; label: string; ic: IconName }[] = [
  { id: "dashboard", href: "/dashboard", label: "Dashboard", ic: "dashboard" },
  { id: "pots", href: "/dashboard/pots", label: "My pots", ic: "coins" },
  { id: "payments", href: "/dashboard/payments", label: "Payments", ic: "list" },
  { id: "invoices", href: "/dashboard/invoices", label: "Invoices", ic: "invoice" },
  { id: "deductions", href: "/dashboard/deductions", label: "Deductions", ic: "receipt" },
  { id: "ask", href: "/dashboard/ask", label: "Ask TaxPot", ic: "chat" },
  { id: "report", href: "/dashboard/report", label: "Tax report", ic: "download" },
  { id: "calculator", href: "/calculator", label: "Tax calculator", ic: "calculator" },
  { id: "help", href: "/dashboard/help", label: "Help / How it works", ic: "help" },
];
const BOTTOM: AppPage[] = ["dashboard", "payments", "invoices", "ask"];
const SHORT: Partial<Record<AppPage, string>> = { dashboard: "Home", payments: "Payments", invoices: "Invoices", ask: "Ask" };

export const APP_CSS = `
.app{display:grid;grid-template-columns:260px minmax(0,1fr);min-height:100vh;background:linear-gradient(to right,var(--surface) 259px,var(--border) 259px,var(--border) 260px,transparent 260px)}
.side{position:sticky;top:0;height:100vh;overflow:auto;background:var(--surface);border-right:1px solid var(--border);padding:var(--s4) var(--s3);display:flex;flex-direction:column;gap:var(--s2)}
.side .logo{padding:6px 10px 14px}
.side .btn{margin:0 4px 10px}
.navlist{display:flex;flex-direction:column;gap:2px}
.navitem{display:flex;align-items:center;gap:12px;min-height:44px;padding:0 12px;border-radius:10px;color:#2E3833;text-decoration:none;font-weight:550;font-size:15px}
.navitem .ic{color:var(--muted)}
.navitem:hover{background:var(--bg);color:var(--ink)}
.navitem[aria-current=page]{background:var(--green-soft);color:var(--green-text);font-weight:650}.navitem[aria-current=page] .ic{color:var(--green-text)}
.side-foot{margin-top:auto;padding:12px;font-size:13px;color:var(--muted);border-top:1px solid var(--border)}
.side-foot a{color:var(--muted)}
.appmain{min-width:0;display:flex;flex-direction:column}
.apptop{position:sticky;top:0;z-index:40;height:64px;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);padding:0 var(--s6);background:rgba(246,247,245,.9);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-bottom:1px solid var(--border)}
.apptop .title{font-weight:650;font-size:15px;color:var(--muted)}
.apptop .logo{display:none}
.appcontent{padding:var(--s6);max-width:1240px;width:100%}
.acct{position:relative}
.acct>summary{list-style:none;display:inline-flex;align-items:center;gap:8px;min-height:44px;padding:0 14px;border:1px solid var(--border);border-radius:999px;background:var(--surface);cursor:pointer;font-weight:600;font-size:14px}
.acct>summary::-webkit-details-marker{display:none}
.acct .dot{width:8px;height:8px;border-radius:99px;background:var(--green)}
.acct .menu{position:absolute;right:0;top:52px;min-width:240px;background:var(--surface);border:1px solid var(--border);border-radius:var(--r);padding:8px;box-shadow:0 12px 32px rgba(14,21,18,.12);z-index:50}
.acct .menu .who{padding:8px 12px 10px;border-bottom:1px solid var(--border);margin-bottom:6px;font-size:13px;color:var(--muted)}
.acct .menu a,.acct .menu button{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:0 12px;border-radius:var(--r-sm);border:0;background:none;color:var(--ink);text-decoration:none;font:550 15px var(--font);cursor:pointer;text-align:left}
.acct .menu a:hover,.acct .menu button:hover{background:var(--bg)}
.drawer{display:none}
.drawer>summary{list-style:none}.drawer>summary::-webkit-details-marker{display:none}
.drawer[open] .drawer-panel{display:flex}
.drawer-panel{display:none;position:fixed;inset:0 auto 0 0;width:min(300px,86vw);background:var(--surface);z-index:80;flex-direction:column;gap:var(--s2);padding:var(--s4) var(--s3);overflow:auto;box-shadow:0 0 40px rgba(0,0,0,.25)}
.drawer[open]>summary:before{content:"";position:fixed;inset:0;background:rgba(14,21,18,.45);z-index:79}
.drawer-close{align-self:flex-end}
.bottomnav{display:none}
.quick{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s3)}
.quick a{display:flex;align-items:center;gap:12px;padding:var(--s4);border:1px solid var(--border);border-radius:var(--r-lg);background:var(--surface);color:var(--ink);text-decoration:none;font-weight:650}
.quick a:hover{border-color:#c4cec8;color:var(--ink)}
.quick .ib{width:40px;height:40px;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;background:#EEF1EF;flex:none}
.quick .ib.gold{background:var(--gold-soft);color:var(--gold-text)}.quick .ib.green{background:var(--green-soft);color:var(--green-text)}
.quick span small{display:block;font-weight:400;font-size:13px;color:var(--muted)}
.potcard .figs{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s3);margin:var(--s4) 0}
.potcard .figs span{display:block;font-size:13px;font-weight:600;color:var(--muted)}.potcard .figs b{font-size:19px;font-variant-numeric:tabular-nums}
.potcard .actions{display:flex;flex-wrap:wrap;gap:var(--s2);border-top:1px solid var(--border);padding-top:var(--s4);margin-top:var(--s4)}
.filters{display:flex;gap:var(--s3);flex-wrap:wrap;align-items:flex-end;margin-bottom:var(--s4)}
.filters>div{min-width:180px}
.tabs{display:flex;gap:var(--s2);flex-wrap:wrap;margin-bottom:var(--s4)}
.tab{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border-radius:999px;border:1px solid var(--border);background:var(--surface);color:var(--ink);text-decoration:none;font-weight:600;font-size:14px}
.tab[aria-current=true]{background:var(--ink);border-color:var(--ink);color:#fff}
.faq details{border-top:1px solid var(--border)}.faq details:first-child{border-top:0}
.faq summary{cursor:pointer;list-style:none;min-height:52px;display:flex;align-items:center;justify-content:space-between;gap:var(--s3);font-weight:650}
.faq summary::-webkit-details-marker{display:none}.faq summary:after{content:"+";color:var(--muted);font-size:20px}.faq details[open] summary:after{content:"−"}
.faq details p{color:var(--muted);margin:0 0 var(--s4)}
@media (max-width:1023px){
 .app{grid-template-columns:minmax(0,1fr);background:none}
 .side{display:none}
 .drawer{display:block}
 .apptop{z-index:70;padding:0 var(--s4);backdrop-filter:none;-webkit-backdrop-filter:none;background:var(--bg)}
 .apptop .title{display:none}.apptop .logo{display:inline-flex}
 .apptop-l{display:flex;align-items:center;gap:4px}
 .appcontent{padding:var(--s5) var(--s4) calc(96px + env(safe-area-inset-bottom))}
 .bottomnav{display:grid;grid-template-columns:repeat(4,1fr);position:fixed;left:0;right:0;bottom:0;z-index:60;background:rgba(255,255,255,.96);backdrop-filter:blur(10px);-webkit-backdrop-filter:blur(10px);border-top:1px solid var(--border);padding-bottom:env(safe-area-inset-bottom)}
 .bottomnav a{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;min-height:60px;color:var(--muted);text-decoration:none;font-size:13px;font-weight:600}
 .bottomnav a[aria-current=page]{color:var(--green-text)}
 .quick{grid-template-columns:minmax(0,1fr)}
 .toast{bottom:84px}
}
@media (max-width:720px){
 .acct>summary{padding:0 10px}.acct .addrtxt{display:none}
 .potcard .figs b{font-size:16px}
 .filters>div{min-width:0;flex:1 1 140px}
}
`;

export interface AppCtx {
  /** Signed-in wallet, or null (not connected). */
  address: string | null;
  page: AppPage;
  title: string;
  /** Toast shown after a redirect (e.g. "Saved"). */
  toast?: string;
  scripts?: string[];
}

function navLinks(active: AppPage, cls = "navitem"): string {
  return NAV.map((n) => `<a class="${cls}" href="${n.href}"${n.id === active ? ' aria-current="page"' : ""}>${icon(n.ic, 20)}<span>${n.label}</span></a>`).join("");
}

function account(address: string | null, next = "/dashboard"): string {
  if (!address) return `<a class="btn btn-primary btn-sm" href="/signin?next=${encodeURIComponent(next)}">${icon("wallet", 16)} Connect wallet</a>`;
  return `<details class="acct"><summary aria-label="Wallet menu"><span class="dot"></span><span class="mono">${esc(shortAddr(address))}</span>${icon("arrowRight", 14, "rot")}</summary><div class="menu">
<div class="who">Connected wallet<br><span class="mono" style="color:var(--ink)">${esc(shortAddr(address))}</span></div>
<button type="button" data-copy="${esc(address)}" data-copied="Address copied">${icon("copy", 18)}Copy address</button>
<a href="${CELOSCAN}/address/${esc(address)}" rel="noopener">${icon("external", 18)}View on Celoscan</a>
<form method="post" action="/auth/signout"><button type="submit">${icon("logout", 18)}Sign out</button></form>
</div></details>`;
}

/** The app frame: sidebar, top bar, content, bottom bar on phones. */
export function appShell(ctx: AppCtx, content: string): string {
  const side = `<a class="logo" href="/">${LOGO}TaxPot</a>
<a class="btn btn-primary" href="/dashboard/new">${icon("plus", 18)} Create a pot</a>
<nav class="navlist" aria-label="App">${navLinks(ctx.page)}</nav>
<div class="side-foot">Estimates only, not tax advice.<br><a href="${REPO}" rel="noopener">Source</a> · <a href="/">Home</a></div>`;
  const current = NAV.find((n) => n.id === ctx.page);
  const inner = `<div class="app">
<aside class="side" aria-label="Sidebar">${side}</aside>
<div class="appmain">
<header class="apptop"><div class="apptop-l">
<details class="drawer"><summary class="iconbtn" aria-label="Open menu">${icon("menu", 22)}</summary><div class="drawer-panel">
<button type="button" class="drawer-close iconbtn" data-close-drawer aria-label="Close menu">${icon("close", 20)}</button>${side}</div></details>
<a class="logo" href="/">${LOGO}TaxPot</a><span class="title">${esc(current?.label ?? ctx.title)}</span></div>
${account(ctx.address)}
</header>
<main id="main" class="appcontent">${content}</main>
</div></div>
<nav class="bottomnav" aria-label="Quick">${BOTTOM.map((id) => {
    const n = NAV.find((x) => x.id === id)!;
    return `<a href="${n.href}"${id === ctx.page ? ' aria-current="page"' : ""}>${icon(n.ic, 22)}${SHORT[id]}</a>`;
  }).join("")}</nav>`;
  return shell(`${ctx.title} · TaxPot`, inner, { scripts: ctx.scripts, extraCss: APP_CSS, toast: ctx.toast });
}

const pageHead = (title: string, sub: string, actions = "") =>
  `<div class="page-h"><div><h1>${title}</h1>${sub ? `<p>${sub}</p>` : ""}</div>${actions ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${actions}</div>` : ""}</div>`;

const noPots = (address: string) =>
  `<div class="card">${emptyState("coins", "No pots pay this wallet yet", `Create a pot with ${esc(shortAddr(address))} as the main wallet and it shows up here. Already made one with a different main wallet? Sign in with that wallet instead.`, `<a class="btn btn-primary" href="/dashboard/new">${icon("plus", 18)} Create a pot</a>`)}</div>`;

/** Pot switcher as tabs: "All pots" optional. */
function potTabs(base: string, pots: PotRecords[], current: string | null, all = true, extra = ""): string {
  if (pots.length < 2 && !all) return "";
  if (pots.length < 2) return "";
  const q = (id: string | null) => `${base}?${id ? `pot=${esc(id)}` : ""}${extra}`;
  return `<nav class="tabs" aria-label="Pots">${all ? `<a class="tab" href="${q(null)}"${current === null ? ' aria-current="true"' : ""}>All pots</a>` : ""}${pots
    .map((p) => `<a class="tab" href="${q(p.pot.id)}"${current === p.pot.id ? ' aria-current="true"' : ""}>${esc(p.pot.label)}</a>`)
    .join("")}</nav>`;
}

// ---------- not connected ----------

export function connectPage(enabled: boolean, next = "/dashboard"): string {
  return appShell(
    { address: null, page: "connect", title: "Connect wallet", scripts: enabled ? ["/static/signin.js"] : [] },
    `<div class="center-card" style="margin-top:24px">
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
<p class="small" style="margin:20px 0 0"><a href="/dashboard/new">New here? Create a pot first</a></p>
</section>
<div class="stack" style="margin-top:16px">
${callout("info", `<p><b>On a phone?</b> Open this page in your wallet app's browser (MetaMask, Zerion and others). <b>On a computer?</b> Use a wallet extension such as MetaMask.</p>`)}
${callout("warn", `<p><b>Your wallet may warn about this site.</b> Many wallets flag any site they haven't reviewed yet. Connecting only shares your address. The message to sign starts with this site's name, says "This is free and sends no transaction" and shows Chain ID 42220 (Celo). TaxPot never asks for your recovery phrase or for a transaction to sign in.</p>`)}
${callout("info", `<p><b>Lost your records link?</b> Signing in with the main wallet brings back every pot paid to it.</p>`)}
</div></div>`,
  );
}

// ---------- dashboard ----------

interface Totals {
  receivedUsd: number;
  forwardedUsd: number;
  savedNgn: number;
  cngnSaved: number;
  pendingUsd: number;
  projectedTaxNgn: number;
  behindNgn: number;
  behindUsd: number;
  anyBehind: boolean;
  anyPayments: boolean;
}
function totals(pots: PotRecords[]): Totals {
  const t: Totals = { receivedUsd: 0, forwardedUsd: 0, savedNgn: 0, cngnSaved: 0, pendingUsd: 0, projectedTaxNgn: 0, behindNgn: 0, behindUsd: 0, anyBehind: false, anyPayments: false };
  for (const r of pots) {
    t.receivedUsd += r.year.receivedUsd;
    t.forwardedUsd += usd(r.pot.totals.forwardedUsdt);
    t.savedNgn += r.year.savedNgn;
    t.cngnSaved += usd(r.pot.totals.cngnSaved);
    t.pendingUsd += usd(r.pot.pendingTaxUsdt);
    t.projectedTaxNgn += r.year.projectedTaxNgn;
    if (r.payments.length) t.anyPayments = true;
    if (r.track.state === "behind") {
      t.anyBehind = true;
      t.behindUsd += r.track.gapUsd;
      t.behindNgn += r.track.gapNgn ?? 0;
    }
  }
  return t;
}

/** "Am I on track?" across all the wallet's pots. */
function accountTrack(pots: PotRecords[], t: Totals): string {
  const pct = t.projectedTaxNgn > 0 ? Math.min(100, (t.savedNgn / t.projectedTaxNgn) * 100) : 0;
  const figs =
    t.projectedTaxNgn > 0
      ? `<div class="track-figs"><div><span>Estimated tax for 2026</span><b>${naira(t.projectedTaxNgn)}</b></div><div class="gold"><span>Saved so far</span><b>${naira(t.savedNgn)}</b></div><div><span>Of the year's tax</span><b>${Math.round(pct)}%</b></div></div>${progress(pct, t.anyBehind ? "amber" : "gold", "Tax saved against the year's estimate")}`
      : "";
  const card = (cls: string, ic: IconName, title: string, text: string) =>
    `<section class="track ${cls}" aria-label="Am I on track?"><div class="track-h"><span class="dot">${icon(ic, 20)}</span><div><p class="eyebrow" style="margin:0">Am I on track?</p><h2>${title}</h2></div></div><p>${text}</p>${figs}</section>`;
  if (t.anyBehind) {
    const z = t.behindNgn > 0 ? naira(t.behindNgn) : dollars(t.behindUsd);
    return card("track-behind", "alert", `You're behind by ${z}`, `TaxPot will save a little more from your next payments (at most half again of the usual share) until you're level.`);
  }
  if (!t.anyPayments) return card("track-neutral", "clock", "Ready for your first payment", `Share your deposit address or send an invoice. Each payment's tax is saved the moment it arrives.${t.projectedTaxNgn > 0 ? ` Estimated tax for 2026: ${naira(t.projectedTaxNgn)}.` : ""}`);
  if (t.projectedTaxNgn === 0) return card("track-ok", "check", "No tax due at this income", "After deductions your income is inside the ₦800,000 tax-free band, so TaxPot forwards everything.");
  return card("track-ok", "check", "You're on track", "Everything you've been paid so far has its tax set aside.");
}

export function dashboardHome(address: string, pots: PotRecords[], toast?: string): string {
  if (!pots.length) return appShell({ address, page: "dashboard", title: "Dashboard", toast }, pageHead("Dashboard", "Your tax at a glance.") + noPots(address));
  const t = totals(pots);
  const recent = pots
    .flatMap((r) => r.payments.map((s) => ({ s, r })))
    .sort((a, b) => b.s.createdAt.localeCompare(a.s.createdAt))
    .slice(0, 5);
  const quick = (href: string, ic: IconName, tone: string, title: string, sub: string) =>
    `<a href="${href}"><span class="ib ${tone}">${icon(ic, 20)}</span><span>${title}<small>${sub}</small></span></a>`;
  return appShell(
    { address, page: "dashboard", title: "Dashboard", toast },
    `${pageHead("Dashboard", `${pots.length} pot${pots.length === 1 ? "" : "s"} paid to ${esc(shortAddr(address))}. Your 2026 tax at a glance.`)}
${accountTrack(pots, t)}
<div class="grid g4" style="margin-top:16px">
${stat("Received", dollars2(t.receivedUsd), { ic: "banknote", sub: "USD₮ this year" })}
${stat("Sent to your wallet", dollars2(t.forwardedUsd), { ic: "wallet", tone: "green", sub: "USD₮, after tax" })}
${stat("Tax saved", naira(t.savedNgn), { ic: "coins", tone: "gold", sub: t.pendingUsd > 0 ? (t.cngnSaved > 0 ? `${cngn(t.cngnSaved)} in your tax pot, the rest converting soon` : "Set aside; converts to cNGN once it reaches $1.20") : `${cngn(t.cngnSaved)} in your tax pot` })}
${stat("Waiting to convert", dollars2(t.pendingUsd), { ic: "clock", sub: "Converted at $1.20 or more" })}
</div>
<h2 style="margin:32px 0 12px">Quick actions</h2>
<div class="quick">
${quick("/dashboard/invoices#new", "invoice", "green", "New invoice", "Get paid with a link and QR code")}
${quick("/dashboard/ask", "chat", "", "Ask TaxPot", "Instant answers from your records")}
${quick("/dashboard/report", "download", "gold", "Download report", "PDF or CSV for 2026")}
</div>
<div class="card-h" style="margin:32px 0 12px"><h2>Recent payments</h2><a class="btn btn-sm btn-secondary" href="/dashboard/payments">View all ${icon("arrowRight", 16)}</a></div>
${recent.length ? paymentsTable(recent, pots.length > 1) : `<div class="card">${emptyState("banknote", "No payments yet", "Send USD₮ on Celo to one of your deposit addresses, or send a client an invoice. Payments show here within about a minute.", `<a class="btn btn-primary" href="/dashboard/invoices#new">${icon("plus", 18)} New invoice</a>`)}</div>`}
<div class="card-h" style="margin:32px 0 12px"><h2>Your pots</h2><a class="btn btn-sm btn-secondary" href="/dashboard/pots">Manage ${icon("arrowRight", 16)}</a></div>
<div class="grid g2">${pots.map(potMini).join("")}</div>`,
  );
}

function potMini(r: PotRecords): string {
  const [label, tone] = TRACK_BADGE[r.track.state];
  return `<a class="card" href="/dashboard/pots#${esc(r.pot.id)}" style="text-decoration:none;color:var(--ink);display:block">
<div class="card-h" style="margin-bottom:6px"><h3>${esc(r.pot.label)}</h3>${badge(label, tone)}</div>
<p class="muted small" style="margin:0">Saves <b style="color:var(--ink)">${r.ratePct.toFixed(1)}%</b> · received ${dollars2(r.year.receivedUsd)} · saved <span class="gold-t">${naira(r.year.savedNgn)}</span></p></a>`;
}

// ---------- my pots ----------

export function potsPage(address: string, pots: PotRecords[], toast?: string): string {
  const card = (r: PotRecords) => {
    const [label, tone] = TRACK_BADGE[r.track.state];
    const id = esc(r.pot.id);
    return `<section class="card potcard" id="${id}">
<div class="card-h" style="margin-bottom:4px"><h2>${esc(r.pot.label)}</h2>${badge(label, tone)}</div>
<p class="muted" style="margin:0">Saves <b style="color:var(--ink)">${r.ratePct.toFixed(1)}%</b> of each payment${r.plan.deductionsNgn > 0 ? ` · ${naira(r.plan.deductionsNgn)} in deductions` : ""}</p>
<div class="figs"><div><span>Received</span><b>${dollars2(r.year.receivedUsd)}</b></div><div><span>Tax saved</span><b class="gold-t">${naira(r.year.savedNgn)}</b></div><div><span>Effective rate</span><b>${r.ratePct.toFixed(2)}%</b></div></div>
<p class="label" style="margin:0 0 6px">Deposit address <span class="muted small" style="font-weight:400">(USD₮ on Celo)</span></p>
${addrBox(r.pot.depositAddress, undefined, "deposit address")}
<dl class="kv" style="margin-top:12px"><dt>Main wallet</dt><dd>${addr(r.pot.mainWallet, { label: "main wallet" })}</dd><dt>Tax-pot wallet</dt><dd>${addr(r.pot.taxWallet, { label: "tax-pot wallet" })}</dd></dl>
<div class="actions">
<a class="btn btn-sm btn-secondary" href="/dashboard/payments?pot=${id}">${icon("list", 16)} Payments (${r.payments.length})</a>
<a class="btn btn-sm btn-secondary" href="/dashboard/invoices?pot=${id}">${icon("invoice", 16)} Invoices (${r.invoices.length})</a>
<a class="btn btn-sm btn-secondary" href="/dashboard/deductions?pot=${id}">${icon("receipt", 16)} Deductions</a>
<a class="btn btn-sm btn-secondary" href="/dashboard/ask?pot=${id}">${icon("chat", 16)} Ask</a>
<a class="btn btn-sm btn-ghost" href="/pot/${id}">${icon("eye", 16)} Public records</a>
</div></section>`;
  };
  return appShell(
    { address, page: "pots", title: "My pots", toast },
    `${pageHead("My pots", "Each pot has its own deposit address and tax rate. Payments to it are split automatically.", `<a class="btn btn-primary" href="/dashboard/new">${icon("plus", 18)} Create a pot</a>`)}
${pots.length ? `<div class="grid g2" style="align-items:start">${pots.map(card).join("")}</div>` : noPots(address)}`,
  );
}

// ---------- create a pot (in the app) ----------

export function newPotAppPage(address: string | null, values: FormValues, error?: string): string {
  return appShell(
    { address, page: "new", title: "Create a pot" },
    `${pageHead("Create a pot", "Three short steps. You'll get a deposit address to share with clients; every payment to it saves your tax automatically.")}
<div class="split-main">${potFormFields(values, error)}
<aside class="stack sticky">
<div class="card"><h3 style="margin-bottom:12px">Main wallet or tax-pot wallet?</h3>
<p class="muted" style="margin:0 0 10px"><b class="green-t">Main wallet</b>: where you spend from. It receives the rest of each payment in USD₮, and it's the wallet you connect to manage your pots.</p>
<p class="muted" style="margin:0"><b class="gold-t">Tax-pot wallet</b>: a separate wallet that only collects your tax savings in naira (cNGN), so they're ready when you file.</p></div>
${NOTICES}
</aside></div>`,
  );
}

// ---------- payments ----------

export function paymentsPage(address: string, pots: PotRecords[], potId: string | null, month: string | null): string {
  const scope = potId ? pots.filter((p) => p.pot.id === potId) : pots;
  const months = [...new Set(pots.flatMap((r) => r.payments.map((s) => s.createdAt.slice(0, 7))))].sort().reverse();
  const rows = scope
    .flatMap((r) => r.payments.map((s) => ({ s, r })))
    .filter(({ s }) => !month || s.createdAt.startsWith(month))
    .sort((a, b) => b.s.createdAt.localeCompare(a.s.createdAt));
  const convs: Conversion[] = scope
    .flatMap((r) => r.conversions)
    .filter((c) => !month || c.createdAt.startsWith(month))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString("en-GB", { month: "long", year: "numeric", timeZone: "UTC" });
  const filters = pots.length
    ? `<form class="filters" method="get" action="/dashboard/payments">
${pots.length > 1 ? `<div><label for="f-pot">Pot</label><select id="f-pot" name="pot"><option value="">All pots</option>${pots.map((p) => `<option value="${esc(p.pot.id)}"${p.pot.id === potId ? " selected" : ""}>${esc(p.pot.label)}</option>`).join("")}</select></div>` : ""}
<div><label for="f-month">Month</label><select id="f-month" name="month"><option value="">All of 2026</option>${months.map((m) => `<option value="${m}"${m === month ? " selected" : ""}>${monthLabel(m)}</option>`).join("")}</select></div>
<button class="btn btn-secondary" type="submit">Apply</button>${potId || month ? `<a class="btn btn-ghost" href="/dashboard/payments">Clear</a>` : ""}</form>`
    : "";
  const sum = (f: (s: Sweep) => string) => rows.reduce((a, { s }) => a + usd(f(s)), 0);
  return appShell(
    { address, page: "payments", title: "Payments" },
    `${pageHead("Payments", "Every payment and how it was split, with Celoscan proof for each step.")}
${pots.length ? filters : ""}
${
  !pots.length
    ? noPots(address)
    : rows.length
      ? `<div class="grid g3" style="margin-bottom:16px">${stat("Received", dollars(sum((s) => s.sweptUsdt)), { ic: "banknote" })}${stat("To your wallet", dollars(sum((s) => s.forwardUsdt)), { ic: "wallet", tone: "green" })}${stat("Tax share", dollars(sum((s) => s.taxUsdt)), { ic: "coins", tone: "gold" })}</div>${paymentsTable(rows, pots.length > 1)}`
      : `<div class="card">${emptyState("banknote", potId || month ? "No payments match" : "No payments yet", potId || month ? "Try another pot or month." : "Send USD₮ on Celo to a deposit address, or send a client an invoice. Payments show here within about a minute.", potId || month ? `<a class="btn btn-secondary" href="/dashboard/payments">Show all payments</a>` : `<a class="btn btn-primary" href="/dashboard/invoices#new">${icon("plus", 18)} New invoice</a>`)}</div>`
}
${convs.length ? `<div class="card-h" style="margin:32px 0 12px"><h2>${icon("swap", 20)} Tax converted to naira</h2><span class="muted small">via Textile FX</span></div>${conversionsTable(convs)}` : ""}`,
  );
}

// ---------- invoices ----------

export function invoicesPage(address: string, pots: PotRecords[], potId: string | null, origin: string, notice?: { ok: boolean; text: string; html?: string }, toast?: string): string {
  const scope = potId ? pots.filter((p) => p.pot.id === potId) : pots;
  const list = scope
    .flatMap((r) => r.invoices.map((i) => ({ i, r })))
    .sort((a, b) => b.i.createdAt.localeCompare(a.i.createdAt));
  const rows = list
    .map(({ i, r }) => {
      const link = `${origin}/i/${i.id}`;
      return `<tr><td class="first" data-label=""><span>${esc(i.clientName)}<span class="cell-sub">${esc(i.description)}${pots.length > 1 ? ` · ${esc(r.pot.label)}` : ""}</span></span></td>
<td class="num" data-label="Amount">${dollars2(i.amountUsd)}</td>
<td class="num" data-label="Received">${dollars2(i.receivedUsd)}</td>
<td data-label="Status">${invoiceBadge(i.status)}</td>
<td data-label="Created"><span>${esc(day(i.createdAt))}${i.dueDate ? `<span class="cell-sub">Due ${esc(i.dueDate)}</span>` : ""}</span></td>
<td data-label=""><span style="display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end">
<button class="btn btn-sm btn-secondary" type="button" data-copy="${esc(link)}" data-copied="Invoice link copied">${icon("link", 16)} Copy link</button>
<button class="btn btn-sm btn-secondary" type="button" data-share="${esc(link)}" data-title="Invoice: ${esc(i.description)}">${icon("share", 16)} Share</button>
<a class="btn btn-sm btn-ghost" href="/i/${esc(i.id)}">${icon("eye", 16)} View</a>
${i.status === "unpaid" ? `<form method="post" action="/dashboard/invoices/${esc(i.id)}/cancel" style="display:inline"><button class="btn btn-sm btn-danger" type="submit">Cancel</button></form>` : ""}
</span></td></tr>`;
    })
    .join("");
  const defaultPot = potId ?? pots[0]?.pot.id;
  const form = pots.length
    ? `<section class="card" id="new"><div class="card-h"><h2>${icon("plus", 20)} New invoice</h2></div>
<form method="post" action="/dashboard/invoices"><div class="grid g2">
${pots.length > 1 ? `<div style="grid-column:1/-1"><label for="inv-pot">Pot<span class="hint">The invoice's payment is split with this pot's rate</span></label><select id="inv-pot" name="pot">${pots.map((p) => `<option value="${esc(p.pot.id)}"${p.pot.id === defaultPot ? " selected" : ""}>${esc(p.pot.label)} (${p.ratePct.toFixed(1)}%)</option>`).join("")}</select></div>` : `<input type="hidden" name="pot" value="${esc(defaultPot)}">`}
<div><label for="inv-client">Client name</label><input id="inv-client" name="clientName" maxlength="60" required placeholder="Bola Studios"></div>
<div><label for="inv-amount">Amount<span class="hint">In USD₮, at least $2</span></label><div class="input-prefix"><span>$</span><input id="inv-amount" name="amount" inputmode="decimal" required placeholder="150"></div></div>
<div><label for="inv-job">Job</label><input id="inv-job" name="description" maxlength="140" required placeholder="Logo design, 3 concepts"></div>
<div><label for="inv-due">Due date <span class="optional">Optional</span></label><input id="inv-due" name="dueDate" type="date"></div>
</div>
<p class="small muted" style="margin:12px 0 0">Each invoice gets its own payment address and QR code. When the client pays, TaxPot saves your tax as usual, and your records show the client and job.</p>
<div class="form-actions"><button class="btn btn-primary" type="submit">${icon("invoice", 18)} Create invoice link</button></div></form></section>`
    : "";
  return appShell(
    { address, page: "invoices", title: "Invoices", toast },
    `${pageHead("Invoices", "Send clients a link with its own payment address. Status updates as they pay.", pots.length ? `<a class="btn btn-primary" href="#new">${icon("plus", 18)} New invoice</a>` : "")}
${notice ? `<div style="margin-bottom:16px">${callout(notice.ok ? "ok" : "error", `<p>${notice.html ?? esc(notice.text)}</p>`)}</div>` : ""}
${potTabs("/dashboard/invoices", pots, potId)}
${
  !pots.length
    ? noPots(address)
    : list.length
      ? `<div class="table-wrap"><table class="stack"><thead><tr><th>Client and job</th><th class="num">Amount</th><th class="num">Received</th><th>Status</th><th>Created</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>`
      : `<div class="card">${emptyState("invoice", "No invoices yet", "Create your first invoice below and send it to a client.")}</div>`
}
<div style="margin-top:24px">${form}</div>`,
  );
}

// ---------- deductions ----------

export function deductionsPage(address: string, pots: PotRecords[], potId: string | null, notice?: { ok: boolean; text: string }, toast?: string): string {
  const r = pots.find((p) => p.pot.id === potId) ?? pots[0];
  if (!r) return appShell({ address, page: "deductions", title: "Deductions" }, pageHead("Deductions", "") + noPots(address));
  const values: FormValues = { income: String(r.pot.projectedIncomeNgn) };
  for (const l of r.plan.lines) values[l.key] = String(l.enteredNgn);
  const id = esc(r.pot.id);
  return appShell(
    { address, page: "deductions", title: "Deductions", toast, scripts: ["/static/deductions.js"] },
    `${pageHead("Deductions", "Under the Nigeria Tax Act 2025 these come off your income before tax and lower your rate. New rates apply to your next payments.")}
${potTabs("/dashboard/deductions", pots, r.pot.id, false)}
${notice ? `<div style="margin-bottom:16px">${callout(notice.ok ? "ok" : "error", `<p>${esc(notice.text)}</p>`)}</div>` : ""}
<div class="split-main">
<form class="card" method="post" action="/dashboard/pots/${id}" id="ded-form">
<div class="card-h"><h2>${esc(r.pot.label)}</h2>${badge(`${r.ratePct.toFixed(2)}% now`, "neutral")}</div>
<div class="field"><label for="income">Projected yearly income<span class="hint">Total before deductions${r.plan.personal ? "; this agent's income stream" : ""}</span></label>
<div class="input-prefix"><span>₦</span><input id="income" name="income" inputmode="numeric" required value="${esc(values.income)}"></div></div>
<div class="form-step"><div class="form-step-h"><span class="stepnum">${icon("receipt", 14)}</span><div><h3>Deductions</h3><p>Yearly amounts in naira. Leave blank if they don't apply.</p></div></div>
${deductionInputs(values)}
<div style="margin-top:16px">${callout("info", `<p><b>Keep receipts for every deduction you claim.</b> The law requires documents for each one. TaxPot doesn't check them.</p>`)}</div></div>
<div class="form-actions"><button class="btn btn-primary" type="submit">${icon("check", 18)} Save and recalculate</button><span class="small muted">Wallets can't be changed here.</span></div>
</form>
<aside class="stack sticky">
<section class="card" id="ded-preview" aria-live="polite"><p class="eyebrow">Your rate, step by step</p>
<div class="track-figs" style="margin-top:4px"><div><span>Effective rate</span><b id="pv-rate">${r.ratePct.toFixed(2)}%</b></div><div class="gold"><span>Tax for 2026</span><b id="pv-tax">${naira(r.plan.annualTaxNgn)}</b></div></div>
<div id="pv-tables">${estimateTables(r.plan, true)}</div>
<p class="small muted" style="margin:12px 0 0">If you've saved too little or too much so far, TaxPot catches up gradually from your next payments. <a href="/calculator?${calcQuery(r)}">Open in the calculator</a>.</p></section>
</aside></div>`,
  );
}

// ---------- ask ----------

export function askAppPage(address: string, pots: PotRecords[], potId: string | null, question: string, ans: Answer | null): string {
  const r = pots.find((p) => p.pot.id === potId) ?? pots[0];
  if (!r) return appShell({ address, page: "ask", title: "Ask TaxPot" }, pageHead("Ask TaxPot", "") + noPots(address));
  const id = esc(r.pot.id);
  const chips = SUGGESTED.map((s) => `<a class="chip" data-loading="ask-out" data-q="${esc(s)}" href="/dashboard/ask?pot=${id}&amp;q=${encodeURIComponent(s)}">${esc(s)}</a>`).join("");
  return appShell(
    { address, page: "ask", title: "Ask TaxPot" },
    `${pageHead("Ask TaxPot", "Instant answers from your own records. No AI, no cost.")}
${potTabs("/dashboard/ask", pots, r.pot.id, false)}
<div class="center-card" style="max-width:820px;margin:0">
<section class="card"><div id="ask-out">
${
  ans
    ? `<div class="qa-q"><span>${esc(question)}</span></div>
<div class="qa-a answer">${ans.paragraphs.map((p) => `<p>${esc(p)}</p>`).join("")}${ans.links.length ? `<div class="chips">${ans.links.map((l) => `<a class="chip" href="${esc(l.href)}"${l.href.startsWith("http") ? ' rel="noopener"' : ""}>${esc(l.label)}</a>`).join("")}</div>` : ""}</div>
<p class="label-est">${icon("info", 14)} Estimates only, not tax advice.</p>`
    : `<div class="qa-a"><p style="margin:0">Hi! Ask me about <b>${esc(r.pot.label)}</b>: how much you've saved, why tax was taken from a payment, what you'd owe if the year ended today, or whether a deduction counts.</p></div>`
}</div>
<div style="border-top:1px solid var(--border);margin-top:16px;padding-top:16px">
<p class="small muted" style="margin:0 0 8px">Suggested questions</p><div class="chips" style="margin-bottom:12px">${chips}</div>
<form method="get" action="/dashboard/ask" data-loading="ask-out" style="display:flex;gap:8px;flex-wrap:wrap"><input type="hidden" name="pot" value="${id}">
<label for="ask-q" class="skip">Your question</label><input id="ask-q" name="q" maxlength="300" required placeholder="e.g. Can I claim my rent of ₦1.2m?" style="flex:1;min-width:200px">
<button class="btn btn-primary" type="submit">Ask</button></form></div>
</section>
<p class="label-est">${icon("info", 14)} Answers use this pot's records and the Nigeria Tax Act 2025 as TaxPot applies it. Estimates only, not tax advice.</p>
</div>`,
  );
}

// ---------- report ----------

export function reportPage(address: string, pots: PotRecords[]): string {
  const card = (r: PotRecords) => {
    const [label, tone] = TRACK_BADGE[r.track.state];
    const id = esc(r.pot.id);
    return `<section class="card"><div class="card-h"><h2>${esc(r.pot.label)}</h2>${badge(label, tone)}</div>
<dl class="kv"><dt>Income received</dt><dd>${dollars2(r.year.receivedUsd)}${r.year.receivedNgn !== null ? ` <span class="muted">(≈${naira(r.year.receivedNgn)})</span>` : ""}</dd>
<dt>Projected income</dt><dd>${naira(r.plan.grossNgn)}</dd>
<dt>Deductions claimed</dt><dd>${naira(r.plan.deductionsNgn)}</dd>
<dt>Chargeable income</dt><dd>${naira(r.plan.chargeableNgn)}</dd>
<dt>Estimated tax for 2026</dt><dd><b>${naira(r.plan.annualTaxNgn)}</b></dd>
<dt>Tax saved</dt><dd class="gold-t"><b>${naira(r.year.savedNgn)}</b></dd>
<dt>Payments</dt><dd>${r.payments.length}${r.invoices.length ? ` · ${r.invoices.length} invoice${r.invoices.length === 1 ? "" : "s"}` : ""}</dd></dl>
<div class="actions" style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px">
<a class="btn btn-sm btn-primary" href="/dashboard/report.pdf?pot=${id}" data-toast-click="Preparing your PDF…">${icon("download", 16)} Download PDF</a>
<a class="btn btn-sm btn-secondary" href="/dashboard/report.csv?pot=${id}" data-toast-click="Preparing your CSV…">${icon("download", 16)} Download CSV</a></div></section>`;
  };
  const t = totals(pots);
  return appShell(
    { address, page: "report", title: "Tax report" },
    `${pageHead("Tax report", "Your 2026 tax savings record: every payment, client, rate and Celoscan proof. Hand it to your accountant when you file.")}
${
  pots.length
    ? `<section class="card" style="margin-bottom:16px"><div class="card-h"><h2>${icon("layers", 20)} All pots</h2>${badge(t.anyBehind ? "Behind" : t.anyPayments ? "On track" : "No payments yet", t.anyBehind ? "amber" : t.anyPayments ? "green" : "neutral")}</div>
<div class="grid g4">${stat("Income received", dollars2(t.receivedUsd))}${stat("Estimated tax", naira(t.projectedTaxNgn))}${stat("Tax saved", naira(t.savedNgn), { tone: "gold" })}${stat("Pots", String(pots.length))}</div>
<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:16px"><a class="btn btn-primary" href="/dashboard/report.pdf?pot=all" data-toast-click="Preparing your PDF…">${icon("download", 18)} Download PDF</a><a class="btn btn-secondary" href="/dashboard/report.csv?pot=all" data-toast-click="Preparing your CSV…">${icon("download", 18)} Download CSV</a></div></section>
<div class="grid g2" style="align-items:start">${pots.map(card).join("")}</div>
<div style="margin-top:16px">${callout("info", `<p><b>Tax savings record, not a tax filing.</b> Keep receipts for deductions. Figures are estimates under the Nigeria Tax Act 2025.</p>`)}</div>`
    : noPots(address)
}`,
  );
}

// ---------- help ----------

export function helpPage(address: string | null): string {
  const step = (n: number, ic: IconName, title: string, text: string) =>
    `<div class="step4"><span class="ib">${icon(ic, 22)}</span><div class="n">STEP ${n}</div><h3>${title}</h3><p>${text}</p></div>`;
  const q = (title: string, body: string) => `<details><summary>${title}</summary><p>${body}</p></details>`;
  return appShell(
    { address, page: "help", title: "Help" },
    `${pageHead("Help / How it works", "Set it up once. Every payment after that handles its own tax.")}
<div class="steps4">
${step(1, "coins", "Create your TaxPot", "Your income and deductions set your tax rate under the 2026 rules.")}
${step(2, "invoice", "Get paid", "Send a client an invoice link, or share your deposit address.")}
${step(3, "split", "It splits itself", "The tax share is saved in naira (cNGN); the rest goes to your wallet in USD₮.")}
${step(4, "target", "Stay on track", "Check your status, ask TaxPot, download your year-end report.")}
</div>
<section class="card faq" style="margin-top:24px"><h2 style="margin-bottom:8px">Questions</h2>
${q("What's the difference between the main wallet and the tax-pot wallet?", "The main wallet receives the rest of each payment in USD₮ and is the wallet you connect to manage your pots. The tax-pot wallet only collects your tax savings in naira (cNGN), kept apart from spending money.")}
${q("How long does a payment take?", "Usually under a minute. Small tax shares are held until they reach $1.20, then converted to cNGN on Textile FX in one go.")}
${q("What does it cost?", "About 1 cent of network fees per payment, paid in USD₮, plus Textile's 0.02% on the naira conversion. TaxPot keeps 0.02 USD₮ at each deposit address for gas.")}
${q("I changed my income or deductions. What happens to past payments?", "New rates apply to your next payments. If you've saved too little so far, TaxPot saves a little more from each payment (at most half again of the usual share) until you're level.")}
${q("Which tokens can I receive?", "USD₮ on Celo only. Other tokens or networks sent to a deposit address aren't processed.")}
${q("Is this tax advice? Does TaxPot file for me?", "No. TaxPot estimates your tax under the Nigeria Tax Act 2025 and saves it for you. It doesn't check documents or file returns. Keep receipts and check with a tax professional.")}
${q("Can I check everything myself?", `Yes. Every payment, conversion and transfer is a Celo transaction with a Celoscan link. The agent's wallet is <a href="${CELOSCAN}/address/0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7" rel="noopener">0x4279…68F7</a>.`)}
</section>
<div style="margin-top:16px">${NOTICES}</div>`,
  );
}

/** Calculator inside the app frame (signed-in visitors). */
export function calculatorApp(address: string, body: string): string {
  return appShell({ address, page: "calculator", title: "Tax calculator" }, body);
}

export { TOAST, proof };
