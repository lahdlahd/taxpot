/**
 * TaxPot design system: tokens, icons, formatters, small components and the public page layout.
 * Server-rendered; every value is escaped. Icons are Lucide-style line icons, drawn inline.
 *
 * Contrast (WCAG AA): white on #0E9F5A is only 3.4:1, so primary buttons use ink text on green
 * (5.4:1) and white on the hover green #0B8049 (5.0:1). Green and gold TEXT on white use darker
 * shades (--green-text 5.4:1, --gold-text 5.9:1); the bright tokens are for fills, bars and icons.
 */
export const esc = (v: unknown) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export const CELOSCAN = "https://celoscan.io";
export const REPO = "https://github.com/lahdlahd/taxpot";

// ---------- formatters ----------
export const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
export const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })}`;
/** Dollars to the cent, for headline figures. */
export const dollars2 = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const cngn = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} cNGN`;
export const shortAddr = (a: string) => `${a.slice(0, 6)}…${a.slice(-4)}`;
export const when = (iso: string) => new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";
export const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

// ---------- icons ----------
const P: Record<string, string> = {
  arrowRight: '<path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  copy: '<rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  external: '<path d="M15 3h6v6"/><path d="M10 14 21 3"/><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>',
  wallet: '<path d="M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1"/><path d="M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4"/>',
  coins: '<circle cx="8" cy="8" r="6"/><path d="M18.09 10.37A6 6 0 1 1 10.34 18"/><path d="M7 6h1v4"/><path d="m16.71 13.88.7.71-2.82 2.82"/>',
  invoice: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/><path d="M16 13H8M16 17H8M10 9H8"/>',
  calculator: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M16 14v4M16 10h.01M12 10h.01M8 10h.01M12 14h.01M8 14h.01M12 18h.01M8 18h.01"/>',
  chat: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><path d="m7 10 5 5 5-5"/><path d="M12 15V3"/>',
  target: '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  receipt: '<path d="M4 2v20l2-1 2 1 2-1 2 1 2-1 2 1 2-1 2 1V2l-2 1-2-1-2 1-2-1-2 1-2-1-2 1Z"/><path d="M16 8h-6a2 2 0 1 0 0 4h4a2 2 0 1 1 0 4H8"/><path d="M12 17.5v-11"/>',
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  split: '<path d="M16 3h5v5"/><path d="M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.17-2.87L3 3"/><path d="m15 9 6-6"/>',
  swap: '<path d="M8 3 4 7l4 4"/><path d="M4 7h16"/><path d="m16 21 4-4-4-4"/><path d="M20 17H4"/>',
  link: '<path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>',
  eye: '<path d="M2.06 12.35a1 1 0 0 1 0-.7 10.75 10.75 0 0 1 19.88 0 1 1 0 0 1 0 .7 10.75 10.75 0 0 1-19.88 0"/><circle cx="12" cy="12" r="3"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  code: '<path d="m16 18 6-6-6-6"/><path d="m8 6-6 6 6 6"/>',
  alert: '<path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3"/><path d="M12 9v4M12 17h.01"/>',
  info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  share: '<path d="M4 12v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8"/><path d="m16 6-4-4-4 4"/><path d="M12 2v13"/>',
  userCheck: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="m16 11 2 2 4-4"/>',
  banknote: '<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>',
  dashboard: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
  list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  file: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z"/><path d="M14 2v4a2 2 0 0 0 2 2h4"/>',
};
export type IconName = keyof typeof P;
export const icon = (name: IconName, size = 18, cls = "") =>
  `<svg class="ic ${cls}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name]}</svg>`;

export const LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" aria-hidden="true"><rect width="28" height="28" rx="8" fill="#0E1512"/><circle cx="14" cy="15" r="7.5" fill="#E0A42E"/><path d="M9.5 6.5h9" stroke="#0E9F5A" stroke-width="2.6" stroke-linecap="round"/><path d="M11 13v5M14 12v6M17 13v5" stroke="#0E1512" stroke-width="1.8" stroke-linecap="round"/></svg>`;
export const LOGO = LOGO_SVG.replace(' xmlns="http://www.w3.org/2000/svg"', ' aria-hidden="true"').replace(' aria-hidden="true" aria-hidden="true"',' aria-hidden="true"');

// ---------- components ----------
/** Short address with Celoscan link, copy button and QR popover. */
export function addr(a: string, opts: { copy?: boolean; qr?: boolean; link?: boolean; label?: string } = {}): string {
  const { copy = true, qr = false, link = true } = opts;
  const text = `<span class="mono">${esc(shortAddr(a))}</span>`;
  return `<span class="addr" title="${esc(a)}">${link ? `<a href="${CELOSCAN}/address/${esc(a)}" rel="noopener" aria-label="${esc(opts.label ?? "Address")} ${esc(a)} on Celoscan">${text}</a>` : text}${
    copy ? `<button type="button" class="iconbtn" data-copy="${esc(a)}" aria-label="Copy ${esc(opts.label ?? "address")}">${icon("copy", 16)}</button>` : ""
  }${qr ? qrPop(a, opts.label) : ""}</span>`;
}

/** QR code for an address, opened on tap (no JavaScript needed). */
export function qrPop(a: string, label = "address"): string {
  return `<details class="qrpop"><summary class="iconbtn" aria-label="Show QR code for ${esc(label)}">${icon("qr", 16)}</summary><div class="qrcard"><img src="/qr/${esc(a)}.svg" width="168" height="168" alt="QR code for ${esc(a)}"><span class="mono small">${esc(shortAddr(a))}</span></div></details>`;
}

/** Full address in a box with copy + QR: for "send money here" moments. */
export function addrBox(a: string, id?: string, label = "address"): string {
  return `<div class="addrbox"><span class="mono full"${id ? ` id="${esc(id)}"` : ""}>${esc(a)}</span><span class="addrbox-actions"><button type="button" class="btn btn-sm btn-secondary" data-copy="${esc(a)}">${icon("copy", 16)} Copy</button>${qrPop(a, label)}</span></div>`;
}

/** "View on Celoscan" proof link. */
export const proof = (hash?: string, label = "View on Celoscan") =>
  hash && hash.startsWith("0x") ? `<a class="proof" href="${CELOSCAN}/tx/${esc(hash)}" rel="noopener">${icon("external", 14)}${esc(label)}</a>` : "";

export type Tone = "green" | "gold" | "amber" | "red" | "neutral";
export const badge = (text: string, tone: Tone = "neutral", ic?: IconName) =>
  `<span class="badge badge-${tone}">${ic ? icon(ic, 14) : ""}${esc(text)}</span>`;

/** A big figure with a small label above it. */
export const stat = (label: string, value: string, opts: { tone?: Tone; ic?: IconName; sub?: string; proofHtml?: string } = {}) =>
  `<div class="stat${opts.tone ? ` stat-${opts.tone}` : ""}"><div class="stat-k">${opts.ic ? icon(opts.ic, 16) : ""}${esc(label)}</div><div class="stat-v num">${value}</div>${opts.sub ? `<div class="stat-sub">${opts.sub}</div>` : ""}${opts.proofHtml ?? ""}</div>`;

export const emptyState = (ic: IconName, title: string, text: string, action = "") =>
  `<div class="empty"><span class="empty-ic">${icon(ic, 22)}</span><p class="empty-t">${esc(title)}</p><p class="empty-p">${text}</p>${action}</div>`;

export const callout = (tone: "info" | "warn" | "error" | "ok", html: string) =>
  `<div class="callout callout-${tone}" role="${tone === "error" ? "alert" : "note"}">${icon(tone === "warn" ? "alert" : tone === "error" ? "alert" : tone === "ok" ? "check" : "info", 18)}<div>${html}</div></div>`;

export const progress = (pct: number, tone: "gold" | "green" | "amber" = "gold", label = "Progress") =>
  `<div class="progress" role="progressbar" aria-label="${esc(label)}" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(pct)}"><i class="progress-${tone}" style="width:${Math.max(0, Math.min(100, pct)).toFixed(1)}%"></i></div>`;

// ---------- CSS ----------
export const CSS = `
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/static/fonts/inter-latin.woff2) format("woff2");unicode-range:U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD}
@font-face{font-family:Inter;font-style:normal;font-weight:100 900;font-display:swap;src:url(/static/fonts/inter-latin-ext.woff2) format("woff2");unicode-range:U+0100-02BA,U+02BD-02C5,U+02C7-02CC,U+02CE-02D7,U+02DD-02FF,U+1D00-1DBF,U+1E00-1E9F,U+1EF2-1EFF,U+2020,U+20A0-20AB,U+20AD-20C0,U+2113,U+2C60-2C7F,U+A720-A7FF}
:root{
--ink:#0E1512;--bg:#F6F7F5;--surface:#FFFFFF;--border:#E3E7E4;--muted:#5E6B64;
--green:#0E9F5A;--green-hover:#0B8049;--green-text:#0A7A45;--green-soft:rgba(14,159,90,.10);
--gold:#E0A42E;--gold-text:#8A5A00;--gold-soft:rgba(224,164,46,.12);
--amber:#F59E0B;--amber-text:#92400E;--amber-soft:rgba(245,158,11,.12);
--red:#DC2626;--red-soft:rgba(220,38,38,.08);
--r-sm:8px;--r:12px;--r-lg:16px;
--s1:4px;--s2:8px;--s3:12px;--s4:16px;--s5:24px;--s6:32px;--s7:48px;--s8:64px;--s9:96px;
--font:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;
--mono:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;
--maxw:1200px;
}
*{box-sizing:border-box}html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;font:400 16px/1.55 var(--font);color:var(--ink);background:var(--bg);font-feature-settings:"cv11","ss01";-webkit-font-smoothing:antialiased}
img,svg{display:block}.ic{display:inline-block;flex:none;vertical-align:middle}.ic.rot{transform:rotate(90deg)}
a{color:var(--green-text);text-decoration-thickness:1px;text-underline-offset:2px}a:hover{color:var(--green-hover)}
:focus-visible{outline:3px solid rgba(14,159,90,.55);outline-offset:2px;border-radius:6px}
h1,h2,h3{letter-spacing:-.02em;margin:0;line-height:1.15}
h1{font-size:clamp(30px,4.2vw,44px);font-weight:750}h2{font-size:22px;font-weight:700}h3{font-size:17px;font-weight:650}
p{margin:0 0 var(--s3)}.muted{color:var(--muted)}.small{font-size:13px}.num{font-variant-numeric:tabular-nums}
.mono{font-family:var(--mono);font-size:14px}.mono.full{overflow-wrap:anywhere;word-break:break-all}
.eyebrow{font-size:13px;font-weight:650;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);margin:0 0 var(--s2)}
.container{max-width:var(--maxw);margin:0 auto;padding:0 var(--s5)}
.skip{position:absolute;left:-999px}.skip:focus{left:var(--s4);top:var(--s4);z-index:99;background:#fff;padding:var(--s2) var(--s3)}

/* buttons */
.btn{display:inline-flex;align-items:center;justify-content:center;gap:var(--s2);min-height:44px;padding:0 var(--s5);border-radius:10px;border:1px solid transparent;font:650 15px/1 var(--font);text-decoration:none;cursor:pointer;white-space:nowrap;transition:background .15s,border-color .15s,color .15s}
.btn-primary{background:var(--green);color:var(--ink)}.btn-primary:hover{background:var(--green-hover);color:#fff}
.btn-secondary{background:var(--surface);color:var(--ink);border-color:var(--border)}.btn-secondary:hover{border-color:#c9d1cc;color:var(--ink);background:#fbfcfb}
.btn-outline-dark{background:transparent;color:#fff;border-color:rgba(255,255,255,.35)}.btn-outline-dark:hover{border-color:#fff;color:#fff}
.btn-ghost{background:transparent;color:var(--ink)}.btn-ghost:hover{background:rgba(14,21,18,.05);color:var(--ink)}
.btn-danger{background:var(--surface);color:var(--red);border-color:rgba(220,38,38,.35)}.btn-danger:hover{background:var(--red-soft);color:var(--red)}
.btn-sm{min-height:36px;padding:0 var(--s3);font-size:14px;border-radius:var(--r-sm)}
.btn-block{width:100%}
.btn[disabled]{opacity:.6;cursor:progress}
.iconbtn{display:inline-flex;align-items:center;justify-content:center;width:36px;height:36px;border-radius:var(--r-sm);border:1px solid transparent;background:transparent;color:var(--muted);cursor:pointer;list-style:none}
.iconbtn:hover{background:rgba(14,21,18,.06);color:var(--ink)}
summary.iconbtn::-webkit-details-marker{display:none}

/* top bar */
.topbar{position:sticky;top:0;z-index:40;background:rgba(246,247,245,.88);backdrop-filter:saturate(1.4) blur(10px);-webkit-backdrop-filter:saturate(1.4) blur(10px);border-bottom:1px solid var(--border)}
.topbar.dark{background:rgba(14,21,18,.92);border-bottom-color:rgba(255,255,255,.08);color:#fff}
.topbar-in{display:flex;align-items:center;justify-content:space-between;gap:var(--s4);height:64px}
.logo{display:inline-flex;align-items:center;gap:10px;font-weight:750;font-size:19px;letter-spacing:-.02em;color:inherit;text-decoration:none}.logo:hover{color:inherit}
.nav{display:flex;align-items:center;gap:var(--s1)}
.nav a.navlink{display:inline-flex;align-items:center;min-height:44px;padding:0 var(--s3);border-radius:var(--r-sm);color:inherit;text-decoration:none;font-weight:550;font-size:15px}
.nav a.navlink:hover{background:rgba(14,21,18,.06)}.dark .nav a.navlink:hover{background:rgba(255,255,255,.08)}
.nav .btn{margin-left:var(--s2)}
.navmenu{display:none;position:relative}
.navmenu>summary{list-style:none;color:inherit}.navmenu>summary::-webkit-details-marker{display:none}
.navmenu .menu{position:absolute;right:0;top:48px;min-width:220px;background:var(--surface);color:var(--ink);border:1px solid var(--border);border-radius:var(--r);padding:var(--s2);box-shadow:0 12px 32px rgba(14,21,18,.12)}
.navmenu .menu a{display:flex;align-items:center;gap:10px;min-height:44px;padding:0 var(--s3);border-radius:var(--r-sm);color:var(--ink);text-decoration:none;font-weight:550}
.navmenu .menu a:hover{background:var(--bg)}

/* cards and layout */
.card{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s5)}
.card+.card,.stack>*+*{margin-top:var(--s4)}
.card-h{display:flex;align-items:center;justify-content:space-between;gap:var(--s3);margin-bottom:var(--s4);flex-wrap:wrap}
.card-h h2,.card-h h3{display:flex;align-items:center;gap:10px}
.card-h .ic{color:var(--muted)}
.grid{display:grid;gap:var(--s4)}
.g2{grid-template-columns:repeat(2,minmax(0,1fr))}.g3{grid-template-columns:repeat(3,minmax(0,1fr))}.g4{grid-template-columns:repeat(4,minmax(0,1fr))}
.split-main{display:grid;grid-template-columns:minmax(0,1.35fr) minmax(0,1fr);gap:var(--s5);align-items:start}
.sticky{position:sticky;top:88px}
.page{padding:var(--s6) 0 var(--s8)}
.page-h{display:flex;align-items:flex-end;justify-content:space-between;gap:var(--s4);flex-wrap:wrap;margin-bottom:var(--s5)}
.page-h p{margin:var(--s2) 0 0;color:var(--muted);font-size:17px;max-width:680px}
.page-h h1{font-size:clamp(28px,3.4vw,36px)}

/* stats */
.stat{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s4) var(--s5)}
.stat-k{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--muted);letter-spacing:.01em}
.stat-v{font-size:26px;font-weight:720;letter-spacing:-.02em;margin-top:6px;line-height:1.15}
.stat-sub{font-size:13px;color:var(--muted);margin-top:4px}
.stat-gold{background:linear-gradient(0deg,var(--gold-soft),var(--gold-soft)),var(--surface);border-color:rgba(224,164,46,.4)}.stat-gold .stat-k{color:var(--gold-text)}
.stat-green .stat-k{color:var(--green-text)}
.stat .proof{margin-top:6px}

/* badges, callouts, progress */
.badge{display:inline-flex;align-items:center;gap:5px;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:650;white-space:nowrap;line-height:1.4}
.badge-neutral{background:#EEF1EF;color:#3D4842}.badge-green{background:var(--green-soft);color:var(--green-text)}.badge-gold{background:var(--gold-soft);color:var(--gold-text)}
.badge-amber{background:var(--amber-soft);color:var(--amber-text)}.badge-red{background:var(--red-soft);color:var(--red)}
.callout{display:flex;gap:var(--s3);align-items:flex-start;border-radius:var(--r);padding:var(--s3) var(--s4);font-size:15px;border:1px solid}
.callout p{margin:0 0 6px}.callout p:last-child{margin:0}.callout>.ic{margin-top:2px}
.callout-info{background:var(--surface);border-color:var(--border);color:var(--ink)}.callout-info>.ic{color:var(--muted)}
.callout-warn{background:var(--amber-soft);border-color:rgba(245,158,11,.35);color:#5b2d06}.callout-warn>.ic{color:var(--amber-text)}
.callout-error{background:var(--red-soft);border-color:rgba(220,38,38,.3);color:#7f1d1d}.callout-error>.ic{color:var(--red)}
.callout-ok{background:var(--green-soft);border-color:rgba(14,159,90,.3);color:#06402a}.callout-ok>.ic{color:var(--green-text)}
.progress{height:10px;background:#E9EDEA;border-radius:999px;overflow:hidden}.progress i{display:block;height:100%;border-radius:999px}
.progress-gold{background:var(--gold)}.progress-green{background:var(--green)}.progress-amber{background:var(--amber)}

/* track card */
.track{border-radius:var(--r-lg);padding:var(--s5);border:1px solid;background:var(--surface)}
.track-ok{border-color:rgba(14,159,90,.35);background:linear-gradient(0deg,var(--green-soft),var(--green-soft)),var(--surface)}
.track-behind{border-color:rgba(245,158,11,.45);background:linear-gradient(0deg,var(--amber-soft),var(--amber-soft)),var(--surface)}
.track-neutral{border-color:var(--border)}
.track-h{display:flex;align-items:center;gap:10px;margin-bottom:var(--s2)}
.track-h .dot{width:36px;height:36px;border-radius:10px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.track-ok .dot{background:var(--green);color:var(--ink)}.track-behind .dot{background:var(--amber);color:var(--ink)}.track-neutral .dot{background:#EEF1EF;color:var(--muted)}
.track-ok h2{color:var(--green-text)}.track-behind h2{color:var(--amber-text)}
.track p{margin:0;max-width:760px}
.track-figs{display:flex;gap:var(--s6);flex-wrap:wrap;margin:var(--s4) 0 var(--s3)}
.track-figs div span{display:block;font-size:13px;font-weight:600;color:var(--muted)}.track-figs div b{font-size:22px;font-weight:720;font-variant-numeric:tabular-nums}
.track-figs .gold b{color:var(--gold-text)}

/* address */
.addr{display:inline-flex;align-items:center;gap:2px;max-width:100%}.addr a{color:var(--ink);text-decoration:none;padding:2px 4px;border-radius:6px}.addr a:hover{background:rgba(14,21,18,.06)}
.addrbox{display:flex;align-items:center;gap:var(--s3);flex-wrap:wrap;border:1px dashed #bcc8c1;background:#FBFCFB;border-radius:var(--r);padding:var(--s3) var(--s4)}
.addrbox .mono.full{flex:1 1 260px;font-size:15px;font-weight:600}
.addrbox-actions{display:flex;align-items:center;gap:var(--s2)}
.qrpop{position:relative;display:inline-block}
.qrpop .qrcard{position:absolute;z-index:30;right:0;top:42px;background:#fff;border:1px solid var(--border);border-radius:var(--r);padding:var(--s3);box-shadow:0 12px 32px rgba(14,21,18,.14);display:flex;flex-direction:column;align-items:center;gap:6px}
.qrpop[open]>summary{background:rgba(14,21,18,.08);color:var(--ink)}
.proof{display:inline-flex;align-items:center;gap:4px;font-size:13px;font-weight:550;color:var(--green-text);text-decoration:none;white-space:nowrap}.proof:hover{text-decoration:underline}

/* tables -> stacked cards on phones */
.table-wrap{overflow:hidden;border:1px solid var(--border);border-radius:var(--r-lg);background:var(--surface)}
table{width:100%;border-collapse:collapse;font-size:15px}
th,td{text-align:left;padding:12px 16px;border-bottom:1px solid var(--border);vertical-align:top}
thead th{font-size:13px;font-weight:650;color:var(--muted);background:#FAFBFA}
tbody tr:last-child td{border-bottom:0}
td.num,th.num{text-align:right}td.first{white-space:nowrap}.hide{display:none}
tr.total td{font-weight:700;background:#FAFBFA}
.cell-sub{display:block;font-size:13px;color:var(--muted);margin-top:2px}
.amt-green{color:var(--green-text);font-weight:600}.amt-gold{color:var(--gold-text);font-weight:600}
.links{display:flex;flex-direction:column;gap:2px}

/* forms */
.field{margin-top:var(--s4)}.field:first-child{margin-top:0}
label,.label{display:block;font-weight:600;font-size:15px;margin-bottom:6px}
.hint{display:block;font-weight:400;font-size:13px;color:var(--muted);margin-top:2px}
input,select,textarea{width:100%;min-height:46px;padding:10px 14px;border:1px solid #CCD5D0;border-radius:10px;font:inherit;font-size:16px;background:#fff;color:var(--ink)}
input:focus,select:focus,textarea:focus{outline:3px solid rgba(14,159,90,.25);border-color:var(--green)}
input.mono{font-family:var(--mono);font-size:15px}
.input-prefix{position:relative}.input-prefix span{position:absolute;left:14px;top:50%;transform:translateY(-50%);color:var(--muted);font-weight:600;pointer-events:none}.input-prefix input{padding-left:32px}
.form-step{border-top:1px solid var(--border);padding-top:var(--s5);margin-top:var(--s5)}
.form-step-h{display:flex;gap:var(--s3);align-items:flex-start;margin-bottom:var(--s4)}
.stepnum{width:28px;height:28px;border-radius:999px;background:var(--ink);color:#fff;font-size:14px;font-weight:700;display:inline-flex;align-items:center;justify-content:center;flex:none}
.form-step-h p{margin:2px 0 0;color:var(--muted);font-size:14px}
.optional{font-size:13px;font-weight:600;color:var(--muted);background:#EEF1EF;border-radius:999px;padding:2px 8px;margin-left:6px;vertical-align:middle}
.form-actions{display:flex;gap:var(--s3);flex-wrap:wrap;align-items:center;margin-top:var(--s5)}

/* empty state */
.empty{text-align:center;padding:var(--s6) var(--s4)}.empty-ic{width:48px;height:48px;border-radius:14px;background:#EEF1EF;color:var(--muted);display:inline-flex;align-items:center;justify-content:center;margin-bottom:var(--s3)}
.empty-t{font-weight:650;margin:0 0 4px}.empty-p{color:var(--muted);margin:0 auto var(--s4);max-width:420px;font-size:15px}

/* chips */
.chips{display:flex;flex-wrap:wrap;gap:var(--s2)}
.chip{display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border:1px solid var(--border);border-radius:999px;background:var(--surface);color:var(--ink);text-decoration:none;font-size:14px;font-weight:550}
.chip:hover{border-color:var(--green);color:var(--ink);background:var(--green-soft)}

/* skeleton */
.skel{display:block;border-radius:8px;background:linear-gradient(90deg,#ECEFED 25%,#F5F7F6 50%,#ECEFED 75%);background-size:200% 100%;animation:skel 1.2s ease-in-out infinite}
@keyframes skel{0%{background-position:200% 0}100%{background-position:-200% 0}}
@media (prefers-reduced-motion:reduce){.skel{animation:none}}
/* toast */
.toast{position:fixed;left:50%;bottom:24px;transform:translate(-50%,20px);opacity:0;background:var(--ink);color:#fff;border-radius:999px;padding:10px 18px;font-size:14px;font-weight:600;display:flex;align-items:center;gap:8px;transition:opacity .2s,transform .2s;z-index:90;pointer-events:none}
.toast.show{opacity:1;transform:translate(-50%,0)}.toast .ic{color:var(--green)}

/* landing */
.hero{background:var(--ink);color:#fff;position:relative;overflow:hidden}
.hero:before{content:"";position:absolute;inset:auto -10% -40% 40%;height:520px;background:radial-gradient(closest-side,rgba(14,159,90,.22),transparent);pointer-events:none}
.hero-in{display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:var(--s7);align-items:center;padding-top:var(--s8);padding-bottom:var(--s9)}
.hero h1{font-size:clamp(36px,5.2vw,58px);line-height:1.04;letter-spacing:-.035em;font-weight:780}
.hero h1 em{font-style:normal;color:var(--gold)}
.hero .sub{font-size:20px;color:#D5DDD8;margin:var(--s4) 0 var(--s3);font-weight:500}
.hero .para{color:#AFBBB4;font-size:16px;max-width:600px}
.hero-ctas{display:flex;gap:var(--s3);flex-wrap:wrap;margin-top:var(--s5)}
.hero-note{display:flex;gap:var(--s4);flex-wrap:wrap;margin-top:var(--s5);color:#AFBBB4;font-size:14px}.hero-note span{display:inline-flex;align-items:center;gap:6px}.hero-note .ic{color:var(--green)}
.splitcard{background:#fff;color:var(--ink);border-radius:20px;padding:var(--s5);box-shadow:0 30px 80px rgba(0,0,0,.35)}
.splitcard .row{display:flex;align-items:center;gap:var(--s3);padding:var(--s3) 0}
.splitcard .row+.row{border-top:1px solid var(--border)}
.splitcard .bub{width:40px;height:40px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;flex:none}
.splitcard .row b{font-size:24px;font-weight:740;letter-spacing:-.02em;font-variant-numeric:tabular-nums;display:block;line-height:1.15}
.splitcard .row span{font-size:14px;color:var(--muted)}
.splitcard .arrow{display:flex;justify-content:center;color:var(--muted);margin:-2px 0}
.bub-in{background:#EEF1EF;color:var(--ink)}.bub-gold{background:var(--gold-soft);color:var(--gold-text)}.bub-green{background:var(--green-soft);color:var(--green-text)}
.gold-t{color:var(--gold-text)!important}.green-t{color:var(--green-text)!important}
.splitcard .foot{display:flex;justify-content:space-between;gap:var(--s3);flex-wrap:wrap;margin-top:var(--s3);padding-top:var(--s3);border-top:1px solid var(--border);font-size:13px;color:var(--muted)}
.section{padding:var(--s9) 0}.section-h{max-width:680px;margin-bottom:var(--s6)}.section-h h2{font-size:clamp(28px,3.4vw,38px);letter-spacing:-.03em}.section-h p{color:var(--muted);font-size:17px;margin-top:var(--s3)}
.steps4{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--s4);counter-reset:s}
.step4{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s5)}
.step4 .ib{width:44px;height:44px;border-radius:12px;background:var(--ink);color:#fff;display:inline-flex;align-items:center;justify-content:center;margin-bottom:var(--s4)}
.step4 .n{font-size:13px;font-weight:700;color:var(--muted);letter-spacing:.06em}
.step4 h3{margin:4px 0 var(--s2)}.step4 p{color:var(--muted);margin:0;font-size:15px}
.features{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s4)}
.feature{background:var(--surface);border:1px solid var(--border);border-radius:var(--r-lg);padding:var(--s5);text-decoration:none;color:var(--ink);transition:border-color .15s,transform .15s}
.feature:hover{border-color:#c4cec8;color:var(--ink);transform:translateY(-1px)}
.feature .ib{width:40px;height:40px;border-radius:11px;display:inline-flex;align-items:center;justify-content:center;margin-bottom:var(--s3);background:#EEF1EF;color:var(--ink)}
.feature .ib.gold{background:var(--gold-soft);color:var(--gold-text)}.feature .ib.green{background:var(--green-soft);color:var(--green-text)}
.feature h3{margin-bottom:6px}.feature p{margin:0;color:var(--muted);font-size:15px}
.trust{background:var(--ink);color:#fff;border-radius:24px;padding:var(--s7) var(--s6);display:grid;grid-template-columns:minmax(0,.9fr) minmax(0,1.1fr);gap:var(--s6);align-items:center}
.trust h2{font-size:clamp(26px,3vw,34px);letter-spacing:-.03em}.trust p{color:#AFBBB4}
.trust-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--s3)}
.trust-item{background:rgba(255,255,255,.05);border:1px solid rgba(255,255,255,.09);border-radius:var(--r);padding:var(--s4);display:flex;gap:var(--s3);align-items:flex-start}
.trust-item .ic{color:var(--gold);margin-top:2px}.trust-item b{display:block;font-size:15px}.trust-item span{font-size:14px;color:#AFBBB4}
.trust-item a{color:#9BE7C0}
.celo-badge{display:inline-flex;align-items:center;gap:8px;border:1px solid rgba(255,255,255,.25);border-radius:999px;padding:6px 14px;font-size:14px;font-weight:650;margin-top:var(--s4)}
.celo-badge i{width:10px;height:10px;border-radius:99px;background:#FCFF52;display:inline-block}
.site-footer{border-top:1px solid var(--border);padding:var(--s6) 0 var(--s7);color:var(--muted);font-size:14px}
.site-footer .container{display:flex;justify-content:space-between;gap:var(--s4);flex-wrap:wrap;align-items:center}
.site-footer nav{display:flex;gap:var(--s4);flex-wrap:wrap}.site-footer a{color:var(--muted)}.site-footer a:hover{color:var(--ink)}

/* public doc-style pages */
.readonly{display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:650;color:var(--muted);background:#EEF1EF;border-radius:999px;padding:4px 10px}
.kv{display:grid;grid-template-columns:auto 1fr;gap:6px var(--s4);font-size:15px}.kv dt{color:var(--muted)}.kv dd{margin:0;text-align:right}
.center-card{max-width:620px;margin:0 auto}
.answer p{font-size:16px}
.qa-q{display:flex;justify-content:flex-end;margin-bottom:var(--s3)}.qa-q span{background:var(--ink);color:#fff;border-radius:16px 16px 4px 16px;padding:10px 14px;max-width:80%}
.qa-a{background:var(--surface);border:1px solid var(--border);border-radius:16px 16px 16px 4px;padding:var(--s4)}
.label-est{display:inline-flex;align-items:center;gap:6px;font-size:13px;color:var(--muted);margin-top:var(--s3)}
details.more{border:1px solid var(--border);border-radius:var(--r);background:var(--surface)}
details.more>summary{cursor:pointer;list-style:none;display:flex;align-items:center;justify-content:space-between;min-height:48px;padding:0 var(--s4);font-weight:650}
details.more>summary::-webkit-details-marker{display:none}
details.more>summary:after{content:"+";font-size:20px;color:var(--muted)}details.more[open]>summary:after{content:"−"}
details.more>.more-b{padding:0 var(--s4) var(--s4)}

/* responsive */
@media (max-width:1024px){
 .hero-in{grid-template-columns:minmax(0,1fr);gap:var(--s6);padding-top:var(--s7);padding-bottom:var(--s8)}
 .steps4{grid-template-columns:repeat(2,minmax(0,1fr))}.features{grid-template-columns:repeat(2,minmax(0,1fr))}
 .trust{grid-template-columns:minmax(0,1fr)}.split-main{grid-template-columns:minmax(0,1fr)}.sticky{position:static}
 .g4{grid-template-columns:repeat(2,minmax(0,1fr))}
 .records-top{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:720px){
 .container{padding:0 var(--s4)}
 .nav .navlink{display:none!important}.navmenu{display:block}
 .nav .btn{margin-left:0;padding:0 var(--s4)}
 .section{padding:var(--s8) 0}.steps4,.features,.g2,.g3,.trust-list{grid-template-columns:minmax(0,1fr)}
 .g4{grid-template-columns:repeat(2,minmax(0,1fr))}
 .card,.track{padding:var(--s4)}.stat{padding:var(--s3) var(--s4)}.stat-v{font-size:21px}
 .trust{padding:var(--s6) var(--s4);border-radius:var(--r-lg)}
 .hero .sub{font-size:18px}.splitcard{padding:var(--s4)}.splitcard .row b{font-size:21px}
 .page{padding:var(--s5) 0 var(--s7)}
 table.stack thead{display:none}
 table.stack,table.stack tbody,table.stack tr,table.stack td{display:block;width:100%}
 table.stack tr{border-bottom:1px solid var(--border);padding:var(--s3) var(--s4)}
 table.stack tbody tr:last-child{border-bottom:0}
 table.stack td{border:0;padding:4px 0;display:flex;justify-content:space-between;gap:var(--s3);text-align:right}
 table.stack td:before{content:attr(data-label);color:var(--muted);font-size:13px;font-weight:600;text-align:left;flex:none}
 table.stack td[data-label=""]:before{display:none}
 table.stack td.first{display:block;text-align:left;font-weight:600;padding-bottom:6px}table.stack td.first:before{display:none}
 table.stack td .links{align-items:flex-end}
 .track-figs{gap:var(--s4)}
 .qrpop .qrcard{right:auto;left:50%;transform:translateX(-50%)}
 .keep3{grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--s2)}.keep3 .stat{padding:var(--s3)}.keep3 .stat-v{font-size:17px}
 .hide-sm{display:none}th,td{padding:10px 12px}
 .iconbtn,.btn-sm{min-height:44px;min-width:44px}.iconbtn{width:44px;height:44px}.chip{min-height:44px}
}
@media (prefers-reduced-motion:reduce){*{transition:none!important;scroll-behavior:auto!important}}
`;

// ---------- public layout ----------
export interface LayoutOpts {
  scripts?: string[];
  /** Extra CSS appended after the base styles (the app shell). */
  extraCss?: string;
  /** Toast shown on load (after a redirect). */
  toast?: string;
  /** Dark top bar (landing hero). */
  dark?: boolean;
  description?: string;
}

const NAV_ITEMS = [
  { href: "/#how", label: "How it works", ic: "help" as IconName },
  { href: "/calculator", label: "Tax calculator", ic: "calculator" as IconName },
];

export function topbar(dark = false): string {
  return `<header class="topbar${dark ? " dark" : ""}"><div class="container topbar-in">
<a class="logo" href="/">${LOGO}TaxPot</a>
<nav class="nav" aria-label="Main">
${NAV_ITEMS.map((n) => `<a class="navlink" href="${n.href}">${n.label}</a>`).join("")}
<a class="btn btn-primary btn-sm" href="/dashboard">Open the app ${icon("arrowRight", 16)}</a>
<details class="navmenu"><summary class="iconbtn" aria-label="Menu">${icon("menu", 22)}</summary><div class="menu">
${NAV_ITEMS.map((n) => `<a href="${n.href}">${icon(n.ic, 18)}${n.label}</a>`).join("")}
<a href="/dashboard/new">${icon("plus", 18)}Create a pot</a><a href="${REPO}" rel="noopener">${icon("code", 18)}Source on GitHub</a>
</div></details>
</nav></div></header>`;
}

export const siteFooter = () => `<footer class="site-footer"><div class="container">
<span>${icon("info", 16)}</span><span style="flex:1;min-width:240px">Estimates only, not tax advice. Built for the Celo <b>Agents Open for Business</b> hackathon.</span>
<nav aria-label="Footer"><a href="/calculator">Tax calculator</a><a href="/#how">How it works</a><a href="${REPO}" rel="noopener">Source (GitHub)</a><a href="${CELOSCAN}/address/0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7" rel="noopener">Agent on Celoscan</a></nav>
</div></footer>`;

export const TOAST = `<div class="toast" id="toast" role="status" aria-live="polite">${icon("check", 16)}<span></span></div>`;

export function shell(title: string, inner: string, opts: LayoutOpts = {}): string {
  const scripts = ["/static/ui.js", ...(opts.scripts ?? [])];
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title><meta name="description" content="${esc(opts.description ?? "TaxPot saves a Nigerian freelancer's income tax automatically, in naira, the moment they're paid in USD₮ on Celo.")}">
<meta name="theme-color" content="#0E1512"><link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preload" href="/static/fonts/inter-latin.woff2" as="font" type="font/woff2" crossorigin>
<style>${CSS}${opts.extraCss ?? ""}</style></head><body${opts.toast ? ` data-toast="${esc(opts.toast)}"` : ""}><a class="skip" href="#main">Skip to content</a>
${inner}
${TOAST}${scripts.map((s) => `<script src="${esc(s)}"></script>`).join("")}</body></html>`;
}

/** Standard public page: top bar, content container, footer. */
export function publicPage(title: string, body: string, opts: LayoutOpts = {}): string {
  return shell(title, `${topbar(opts.dark)}<main id="main" class="page"><div class="container">${body}</div></main>${siteFooter()}`, opts);
}
