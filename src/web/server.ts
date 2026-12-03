/**
 * TaxPot's web server: setup page, per-pot records, JSON API and health. Node's http module only.
 *
 *   GET  /               landing page (old prefilled links like /?income=… redirect to /new)
 *   GET  /new            create a pot (fields can be prefilled from the query string, e.g. from the calculator)
 *   GET  /qr/:addr.svg   QR code for a Celo address (image)
 *   GET  /calculator     free public 2026 tax calculator (query: income + deductions)
 *   POST /pots           create a pot from the form, then redirect to its records page
 *   GET  /pot/:id        records page
 *   POST /api/pots       create a pot (JSON)
 *   GET  /api/pots/:id   records (JSON)
 *   GET  /signin         wallet sign-in (SIWE); POST /auth/challenge, /auth/verify, /auth/signout
 *   GET  /dashboard      the app (signed in): /dashboard, /pots, /new, /payments, /invoices, /deductions, /ask, /report, /help
 *   POST /dashboard/pots/:id edits income and deductions; POST /dashboard/invoices creates an invoice
 *   GET  /api/estimate   read-only tax estimate for the live preview (income + deductions in the query)
 *   GET  /i/:id          invoice page for the client (M7); owners create/cancel invoices from /dashboard
 *   GET  /health         agent status (JSON)
 *   GET  /agent.json     ERC-8004 registration card
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { getRequestListener } from "@hono/node-server";
import type { Address } from "viem";
import { createPot, PotInputError, type PotInput } from "../pots.js";
import type { Pot, Store } from "../store.js";
import { askPage, calculatorPage, estimateTables, invoicePage, landingPage, messagePage, newPotPage, notFoundPage, potPage, signinPage, type FormValues } from "./html.js";
import { askAppPage, dashboardHome, deductionsPage, helpPage, invoicesPage, paymentsPage, potsPage, reportPage } from "./app.js";
import QRCode from "qrcode";
import { createInvoice, findInvoice, invoiceReceived, invoiceStatus, InvoiceInputError, paymentUri } from "../invoices.js";
import { TOKENS } from "../lib/config.js";
import { buildReport, reportCsv, reportPdf } from "../report.js";
import { answer } from "../ask.js";
import { recordsContext, systemPrompt, type AiAsk, type AiBudget } from "../ai.js";
import { Auth, AuthError, clearCookieHeader, sessionCookieHeader } from "../auth.js";
import { editPlan, ownsPot, potsOwnedBy } from "../account.js";
import { DEDUCTION_FIELDS, DeductionInputError, estimate, parseDeductions } from "../tax/deductions.js";
import { MAX_INCOME_NGN } from "../pots.js";
import { potRecords } from "./records.js";
import { LOGO_SVG, esc } from "./ui.js";

export interface AgentStatus {
  startedAt: string;
  agentAddress: string;
  tag: string;
  floatUsdt: string | null;
  lastTickAt: string | null;
  lastTickError: string | null;
}

export interface WebDeps {
  store: Store;
  derive: (index: number) => Address;
  status: () => AgentStatus;
  /** Most pots this host will hold (each one adds a balance check to every tick). */
  maxPots?: number;
  /** Pot creations allowed per client IP per hour. */
  createsPerHour?: number;
  now?: () => number;
  /** Handles /x402/* (the paid save-my-tax service); answers 404 there when absent. */
  x402?: (req: IncomingMessage, res: ServerResponse) => unknown;
  /** Wallet sign-in; null/absent when SESSION_SECRET isn't set (sign-in pages say so). */
  auth?: Auth | null;
  /** Paid AI answers for owners (M8); null/absent when not switched on. */
  ai?: { ask: AiAsk; budget: AiBudget } | null;
}

/** Adapts a Hono app (the x402 service) to Node's http handler. */
export const honoListener = (fetch: (r: Request) => Response | Promise<Response>) => getRequestListener(fetch);

const MAX_BODY = 8 * 1024;
const POT_ID = /^pot_[a-z0-9]{4,32}$/;
const INVOICE_ID = /^inv_[A-Za-z0-9_-]{10,40}$/;

const SECURITY_HEADERS = {
  "Content-Security-Policy":
    "default-src 'none'; script-src 'self'; connect-src 'self'; style-src 'unsafe-inline'; img-src 'self'; font-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

function send(res: ServerResponse, code: number, type: string, body: string, extra: Record<string, string> = {}) {
  res.writeHead(code, { "Content-Type": type, "Cache-Control": "no-store", ...SECURITY_HEADERS, ...extra });
  res.end(body);
}
const html = (res: ServerResponse, code: number, body: string) => send(res, code, "text/html; charset=utf-8", body);
const json = (res: ServerResponse, code: number, body: unknown) =>
  send(res, code, "application/json; charset=utf-8", JSON.stringify(body, null, 2));

class TooLarge extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      size += c.length;
      if (size > MAX_BODY) {
        // Stop buffering but keep draining, so the client still gets a 413 instead of a reset.
        req.removeAllListeners("data");
        req.resume();
        reject(new TooLarge());
      } else chunks.push(c);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/** Railway (and most hosts) put the client IP first in X-Forwarded-For. */
function clientIp(req: IncomingMessage): string {
  const fwd = req.headers["x-forwarded-for"];
  const first = (Array.isArray(fwd) ? fwd[0] : fwd)?.split(",")[0]?.trim();
  return first || req.socket.remoteAddress || "unknown";
}

const STATIC_FILES: Record<string, string> = {
  "signin.js": "text/javascript; charset=utf-8",
  "invoice.js": "text/javascript; charset=utf-8",
  "ui.js": "text/javascript; charset=utf-8",
  "deductions.js": "text/javascript; charset=utf-8",
  "fonts/inter-latin.woff2": "font/woff2",
  "fonts/inter-latin-ext.woff2": "font/woff2",
  "fonts/OFL.txt": "text/plain; charset=utf-8",
};
const STATIC = (() => {
  const cache = new Map<string, Buffer>();
  return (name: string): Buffer => {
    if (!(name in STATIC_FILES)) throw new Error("unknown static file");
    if (!cache.has(name)) cache.set(name, readFileSync(new URL(`../../public/static/${name}`, import.meta.url)));
    return cache.get(name)!;
  };
})();
const FORM_KEYS = ["label", "income", "main", "tax", ...DEDUCTION_FIELDS.map((f) => f.key)];
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/** Host and scheme as the browser sees them (Railway terminates TLS and sets X-Forwarded-Proto). */
function origin(req: IncomingMessage): { host: string; scheme: "http" | "https" } {
  const host = String(req.headers["x-forwarded-host"] ?? req.headers.host ?? "localhost").split(",")[0].trim();
  const proto = String(req.headers["x-forwarded-proto"] ?? "").split(",")[0].trim();
  return { host, scheme: proto === "https" ? "https" : "http" };
}

/** Rejects cross-site POSTs to session endpoints (on top of SameSite=Lax cookies). */
function sameOrigin(req: IncomingMessage): boolean {
  const { host } = origin(req);
  const sameHost = (u: string) => {
    try {
      return new URL(u).host === host;
    } catch {
      return false;
    }
  };
  const o = req.headers.origin;
  // A real origin must be this site (host match: TLS ends at Railway's proxy, so don't compare schemes).
  if (o && o !== "null") return sameHost(o);
  // Wallet in-app browsers often send "Origin: null" (or none) for form posts: fall back to Referer.
  const ref = req.headers.referer;
  if (ref) return sameHost(ref);
  return true; // no Origin or Referer (non-browser clients); the session cookie is SameSite=Lax anyway
}

/** Form values from a query string (only known fields, length-limited). */
function formFromQuery(q: URLSearchParams): FormValues {
  const out: Record<string, string> = {};
  for (const k of ["label", "income", "main", "tax", ...DEDUCTION_FIELDS.map((f) => f.key)] as const) {
    const v = q.get(k);
    if (v) out[k] = v.slice(0, 64);
  }
  return out as FormValues;
}

export function createHandler(deps: WebDeps) {
  const maxPots = deps.maxPots ?? 300;
  const perHour = deps.createsPerHour ?? 5;
  const now = deps.now ?? Date.now;
  const creates = new Map<string, number[]>();
  let card: string | null = null;

  function allowCreate(ip: string): string | null {
    if (deps.store.state.pots.length >= maxPots) return "TaxPot is full for this test round. Try again later.";
    const recent = (creates.get(ip) ?? []).filter((t) => now() - t < 3_600_000);
    if (recent.length >= perHour) return "Too many pots from this connection. Try again in an hour.";
    recent.push(now());
    creates.set(ip, recent);
    return null;
  }

  type CreateResult = { pot: Pot } | { error: string; code: 400 | 429 };
  function tryCreate(input: PotInput, ip: string): CreateResult {
    const blocked = allowCreate(ip);
    if (blocked) return { error: blocked, code: 429 };
    try {
      return { pot: createPot(deps.store, input, deps.derive) };
    } catch (e) {
      // Bad input doesn't use up the caller's hourly allowance.
      const list = creates.get(ip);
      list?.pop();
      if (e instanceof PotInputError) return { error: e.message, code: 400 };
      throw e;
    }
  }

  const challenges = new Map<string, number[]>();
  function allowChallenge(ip: string): boolean {
    const recent = (challenges.get(ip) ?? []).filter((t) => now() - t < 10 * 60_000);
    if (recent.length >= 30) return false;
    recent.push(now());
    challenges.set(ip, recent);
    return true;
  }
  const auth = deps.auth ?? null;
  const signedIn = (req: IncomingMessage) => (auth ? auth.read(req.headers.cookie) : null);

  const records = (address: Address) => potsOwnedBy(deps.store.state, address).map((p) => potRecords(deps.store.state, p.id)!);
  const toSignin = (res: ServerResponse, next: string) => {
    res.writeHead(303, { Location: next === "/dashboard" ? "/signin" : `/signin?next=${encodeURIComponent(next)}`, ...SECURITY_HEADERS });
    res.end();
  };
  const potParam = (url: URL) => {
    const p = url.searchParams.get("pot");
    return p && POT_ID.test(p) ? p : null;
  };
  const siteOrigin = (req: IncomingMessage) => {
    const { host, scheme } = origin(req);
    return `${scheme}://${host}`;
  };

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const method = req.method ?? "GET";

      if (path.startsWith("/x402/")) {
        if (deps.x402) return void (await deps.x402(req, res));
        return json(res, 404, { error: "Not found" });
      }

      if (method === "GET" && path === "/") {
        // Old links prefilled the setup form on the home page; the form now lives at /new.
        if (FORM_KEYS.some((k) => url.searchParams.has(k))) {
          res.writeHead(303, { Location: `/new${url.search}`, ...SECURITY_HEADERS });
          return void res.end();
        }
        return html(res, 200, landingPage());
      }

      if (method === "GET" && (path === "/favicon.svg" || path === "/favicon.ico")) {
        return send(res, 200, "image/svg+xml", LOGO_SVG, { "Cache-Control": "public, max-age=86400" });
      }


      const qrMatch = /^\/qr\/(0x[0-9a-fA-F]{40})\.svg$/.exec(path);
      if (method === "GET" && qrMatch && ADDRESS.test(qrMatch[1])) {
        const svg = await QRCode.toString(qrMatch[1], { type: "svg", margin: 1, errorCorrectionLevel: "M" });
        return send(res, 200, "image/svg+xml", svg, { "Cache-Control": "public, max-age=86400" });
      }

      if (method === "GET" && path === "/calculator") {
        const values = formFromQuery(url.searchParams);
        const me = signedIn(req);
        if (!values.income) return html(res, 200, calculatorPage(values, null, undefined, me));
        const income = Number(values.income.replace(/[_,\s₦]/g, ""));
        if (!Number.isFinite(income) || income < 0 || income > MAX_INCOME_NGN) {
          return html(res, 400, calculatorPage(values, null, "Enter your yearly income as a whole number of naira, e.g. 5000000.", me));
        }
        try {
          return html(res, 200, calculatorPage(values, estimate(income, parseDeductions(values)), undefined, me));
        } catch (e) {
          if (e instanceof DeductionInputError) return html(res, 400, calculatorPage(values, null, e.message, me));
          throw e;
        }
      }

      if (method === "GET" && path.startsWith("/static/") && path.slice("/static/".length) in STATIC_FILES) {
        const name = path.slice("/static/".length);
        res.writeHead(200, {
          "Content-Type": STATIC_FILES[name],
          "Cache-Control": name.startsWith("fonts/") ? "public, max-age=31536000, immutable" : "public, max-age=300",
          ...SECURITY_HEADERS,
        });
        return void res.end(STATIC(name));
      }

      if (method === "GET" && path === "/signin") {
        const nextRaw = url.searchParams.get("next") ?? "/dashboard";
        const next = /^\/dashboard(\/[a-z]+)?$/.test(nextRaw) ? nextRaw : "/dashboard";
        if (signedIn(req)) {
          res.writeHead(303, { Location: next, ...SECURITY_HEADERS });
          return void res.end();
        }
        return html(res, 200, signinPage(!!auth, next));
      }

      if (method === "POST" && (path === "/auth/challenge" || path === "/auth/verify")) {
        if (!auth) return json(res, 503, { error: "Sign-in isn't switched on for this site yet." });
        if (!sameOrigin(req)) return json(res, 403, { error: "Cross-site request refused." });
        let body: Record<string, unknown>;
        try {
          body = JSON.parse(await readBody(req));
        } catch (e) {
          if (e instanceof TooLarge) throw e;
          return json(res, 400, { error: "Body must be JSON." });
        }
        const { host, scheme } = origin(req);
        try {
          if (path === "/auth/challenge") {
            if (!allowChallenge(clientIp(req))) return json(res, 429, { error: "Too many sign-in attempts. Try again in a few minutes." });
            return json(res, 200, { message: auth.challenge(String(body.address ?? ""), host, scheme) });
          }
          const address = await auth.login(String(body.message ?? ""), String(body.signature ?? ""), host);
          return send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, address, redirect: "/dashboard" }), {
            "Set-Cookie": sessionCookieHeader(auth.session(address), scheme === "https"),
          });
        } catch (e) {
          if (e instanceof AuthError) return json(res, 400, { error: e.message });
          throw e;
        }
      }

      if (method === "POST" && path === "/auth/signout") {
        res.writeHead(303, { Location: "/", "Set-Cookie": clearCookieHeader(origin(req).scheme === "https"), ...SECURITY_HEADERS });
        return void res.end();
      }

      if (method === "GET" && path === "/api/estimate") {
        const values = formFromQuery(url.searchParams);
        const income = Number((values.income ?? "").replace(/[_,\s₦]/g, ""));
        if (!values.income || !Number.isFinite(income) || income < 0 || income > MAX_INCOME_NGN) return json(res, 400, { error: "Enter your yearly income as a whole number of naira." });
        try {
          const e = estimate(income, parseDeductions(values));
          return json(res, 200, { ratePct: e.rateOnGross * 100, annualTaxNgn: e.annualTaxNgn, chargeableNgn: e.chargeableNgn, deductionsNgn: e.deductionsNgn, html: estimateTables(e, true) });
        } catch (e) {
          if (e instanceof DeductionInputError) return json(res, 400, { error: e.message });
          throw e;
        }
      }

      if (method === "GET" && (path === "/new" || path === "/dashboard/new")) {
        const values = formFromQuery(url.searchParams);
        const address = signedIn(req);
        if (address && !values.main) values.main = address;
        return html(res, 200, newPotPage(values, undefined, address));
      }

      if (method === "GET" && path === "/dashboard/help") return html(res, 200, helpPage(signedIn(req)));

      const appMatch = /^\/dashboard(?:\/(pots|payments|invoices|deductions|ask|report))?$/.exec(path);
      if (method === "GET" && appMatch) {
        const address = signedIn(req);
        if (!address) return toSignin(res, path);
        const pots = records(address);
        const pot = potParam(url);
        switch (appMatch[1]) {
          case undefined:
            return html(res, 200, dashboardHome(address, pots, url.searchParams.get("saved") ? "Saved. Your new rate applies to your next payments." : undefined));
          case "pots":
            return html(res, 200, potsPage(address, pots));
          case "payments": {
            const month = url.searchParams.get("month");
            return html(res, 200, paymentsPage(address, pots, pot, month && /^\d{4}-\d{2}$/.test(month) ? month : null));
          }
          case "invoices": {
            const made = url.searchParams.get("invoice");
            const link = made && INVOICE_ID.test(made) ? `${siteOrigin(req)}/i/${made}` : null;
            const notice = link
              ? { ok: true, text: "", html: `<b>Invoice created.</b> Send your client this link: ${esc(link)} <span style="display:inline-flex;gap:6px;margin-left:4px;vertical-align:middle"><button class="btn btn-sm btn-secondary" type="button" data-copy="${esc(link)}" data-copied="Invoice link copied">Copy link</button><button class="btn btn-sm btn-secondary" type="button" data-share="${esc(link)}">Share</button></span>` }
              : undefined;
            return html(res, 200, invoicesPage(address, pots, pot, siteOrigin(req), notice, url.searchParams.get("cancelled") ? "Invoice cancelled" : undefined));
          }
          case "deductions":
            return html(res, 200, deductionsPage(address, pots, pot, undefined, url.searchParams.get("saved") ? "Saved. Your new rate applies to your next payments." : undefined));
          case "ask": {
            const q = (url.searchParams.get("q") ?? "").trim().slice(0, 300);
            const r = pots.find((p) => p.pot.id === pot) ?? pots[0];
            return html(res, 200, askAppPage(address, pots, r?.pot.id ?? null, q, r && q ? answer(r, q) : null));
          }
          case "report":
            return html(res, 200, reportPage(address, pots));
        }
      }

      const reportMatch = /^\/dashboard\/report\.(csv|pdf)$/.exec(path);
      if (method === "GET" && reportMatch) {
        const address = signedIn(req);
        if (!address) return toSignin(res, "/dashboard/report");
        const potParam = url.searchParams.get("pot") ?? "all";
        if (potParam !== "all" && !POT_ID.test(potParam)) return html(res, 404, notFoundPage());
        const year = Number(url.searchParams.get("year") ?? new Date(now()).getUTCFullYear());
        if (!Number.isInteger(year) || year < 2026 || year > 2100) return html(res, 400, messagePage("Bad year", "Reports start in 2026."));
        const report = buildReport(deps.store.state, address, potParam, year, new Date(now()));
        if (potParam !== "all" && !report.pots.length) return html(res, 404, notFoundPage());
        const name = `taxpot-${year}-${potParam === "all" ? "all-pots" : potParam}`;
        if (reportMatch[1] === "csv") {
          return send(res, 200, "text/csv; charset=utf-8", reportCsv(report), { "Content-Disposition": `attachment; filename="${name}.csv"` });
        }
        const pdf = await reportPdf(report);
        res.writeHead(200, { "Content-Type": "application/pdf", "Content-Disposition": `attachment; filename="${name}.pdf"`, "Cache-Control": "no-store", ...SECURITY_HEADERS });
        return void res.end(pdf);
      }

      const newInvoice = /^\/dashboard\/pots\/([^/]+)\/invoices$/.exec(path);
      const cancelInvoice = /^\/dashboard\/invoices\/([^/]+)\/cancel$/.exec(path);
      if (method === "POST" && (newInvoice || cancelInvoice || path === "/dashboard/invoices")) {
        const address = signedIn(req);
        if (!address) return toSignin(res, "/dashboard/invoices");
        if (!sameOrigin(req)) return html(res, 403, messagePage("Refused", "Cross-site request refused."));
        const invoicesWith = (code: number, text: string) => html(res, code, invoicesPage(address, records(address), null, siteOrigin(req), { ok: false, text }));
        if (!cancelInvoice) {
          const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
          const potId = newInvoice ? newInvoice[1] : (form.pot ?? "");
          const pot = POT_ID.test(potId) ? deps.store.state.pots.find((p) => p.id === potId) : undefined;
          if (!pot || !ownsPot(pot, address)) return html(res, 404, notFoundPage());
          try {
            const inv = createInvoice(deps.store, pot, { clientName: form.clientName ?? "", description: form.description ?? "", amount: form.amount ?? "", dueDate: form.dueDate || undefined }, deps.derive);
            res.writeHead(303, { Location: `/dashboard/invoices?invoice=${inv.id}`, ...SECURITY_HEADERS });
            return void res.end();
          } catch (e) {
            if (e instanceof InvoiceInputError) return invoicesWith(400, `${pot.label}: ${e.message}`);
            throw e;
          }
        }
        const inv = INVOICE_ID.test(cancelInvoice[1]) ? findInvoice(deps.store.state, cancelInvoice[1]) : undefined;
        const pot = inv ? deps.store.state.pots.find((p) => p.id === inv.potId) : undefined;
        if (!inv || !pot || !ownsPot(pot, address)) return html(res, 404, notFoundPage());
        if (invoiceStatus(deps.store.state, inv) !== "unpaid") return invoicesWith(400, "Only unpaid invoices can be cancelled.");
        inv.cancelled = true;
        deps.store.save();
        res.writeHead(303, { Location: `/dashboard/invoices?cancelled=1`, ...SECURITY_HEADERS });
        return void res.end();
      }

      const invoiceMatch = /^\/i\/([^/]+)$/.exec(path);
      if (method === "GET" && invoiceMatch) {
        const inv = INVOICE_ID.test(invoiceMatch[1]) ? findInvoice(deps.store.state, invoiceMatch[1]) : undefined;
        const pot = inv ? deps.store.state.pots.find((p) => p.id === inv.potId) : undefined;
        if (!inv || !pot) return html(res, 404, notFoundPage());
        const uri = paymentUri(inv, TOKENS.USDT.address);
        const qrSvg = await QRCode.toString(uri, { type: "svg", margin: 0, errorCorrectionLevel: "M" });
        return html(
          res,
          200,
          invoicePage({
            id: inv.id,
            from: pot.label,
            clientName: inv.clientName,
            description: inv.description,
            amountUsd: Number(inv.amountUsdt) / 1e6,
            receivedUsd: Number(invoiceReceived(deps.store.state, inv)) / 1e6,
            status: invoiceStatus(deps.store.state, inv),
            dueDate: inv.dueDate,
            depositAddress: inv.depositAddress,
            paymentUri: uri,
            qrSvg,
          }),
        );
      }

      const editMatch = /^\/dashboard\/pots\/([^/]+)$/.exec(path);
      if (method === "POST" && editMatch) {
        const address = signedIn(req);
        if (!address) return toSignin(res, "/dashboard/deductions");
        if (!sameOrigin(req)) return html(res, 403, messagePage("Refused", "Cross-site request refused."));
        const pot = POT_ID.test(editMatch[1]) ? deps.store.state.pots.find((p) => p.id === editMatch[1]) : undefined;
        if (!pot || !ownsPot(pot, address)) return html(res, 404, notFoundPage());
        const form = Object.fromEntries(new URLSearchParams(await readBody(req)));
        try {
          editPlan(deps.store, pot, { income: form.income ?? "", deductions: form });
        } catch (e) {
          if (e instanceof PotInputError) return html(res, 400, deductionsPage(address, records(address), pot.id, { ok: false, text: e.message }));
          throw e;
        }
        res.writeHead(303, { Location: `/dashboard/deductions?pot=${pot.id}&saved=1`, ...SECURITY_HEADERS });
        return void res.end();
      }

      if (method === "GET" && path === "/health") {
        return json(res, 200, { ok: true, pots: deps.store.state.pots.length, ...deps.status() });
      }

      if (method === "GET" && path === "/agent.json") {
        card ??= readFileSync(new URL("../../public/agent.json", import.meta.url), "utf8");
        return send(res, 200, "application/json; charset=utf-8", card);
      }

      if (method === "POST" && path === "/pots") {
        const form = Object.fromEntries(new URLSearchParams(await readBody(req))) as FormValues;
        const input = { label: form.label ?? "", income: form.income ?? "", main: form.main ?? "", tax: form.tax ?? "", deductions: form };
        const r = tryCreate(input, clientIp(req));
        if ("error" in r) return html(res, r.code, newPotPage(form, r.error, signedIn(req)));
        res.writeHead(303, { Location: `/pot/${r.pot.id}?new=1`, ...SECURITY_HEADERS });
        return void res.end();
      }

      if (method === "POST" && path === "/api/pots") {
        let body: Partial<PotInput>;
        try {
          body = JSON.parse(await readBody(req));
        } catch (e) {
          if (e instanceof TooLarge) throw e;
          return json(res, 400, { error: "Body must be JSON: {label, income, main, tax}" });
        }
        const input = { label: body.label ?? "", income: body.income ?? "", main: body.main ?? "", tax: body.tax ?? "", deductions: body.deductions };
        const r = tryCreate(input, clientIp(req));
        if ("error" in r) return json(res, r.code, { error: r.error });
        const { id, depositAddress, mainWallet, taxWallet, projectedIncomeNgn } = r.pot;
        return json(res, 201, { id, depositAddress, mainWallet, taxWallet, projectedIncomeNgn, records: `/pot/${id}` });
      }

      const askMatch = /^\/pot\/([^/]+)\/ask$/.exec(path);
      if (method === "GET" && askMatch) {
        const r = POT_ID.test(askMatch[1]) ? potRecords(deps.store.state, askMatch[1]) : null;
        if (!r) return html(res, 404, notFoundPage());
        const q = (url.searchParams.get("q") ?? "").trim().slice(0, 300) || "What can you tell me?";
        const mode = !deps.ai ? "off" : ownsPot(r.pot, signedIn(req)) ? "owner" : "signin";
        return html(res, 200, askPage(r, q, answer(r, q), { mode }));
      }

      const askAiMatch = /^\/pot\/([^/]+)\/ask-ai$/.exec(path);
      if (method === "POST" && askAiMatch) {
        const r = POT_ID.test(askAiMatch[1]) ? potRecords(deps.store.state, askAiMatch[1]) : null;
        if (!r) return html(res, 404, notFoundPage());
        const address = signedIn(req);
        if (!deps.ai || !address || !ownsPot(r.pot, address)) return html(res, 403, messagePage("Not allowed", "Only the pot's owner, signed in, can ask the AI."));
        if (!sameOrigin(req)) return html(res, 403, messagePage("Refused", "Cross-site request refused."));
        const q = (new URLSearchParams(await readBody(req)).get("q") ?? "").trim().slice(0, 300);
        if (!q) return html(res, 400, messagePage("No question", "Type a question first."));
        const base = answer(r, q);
        const blocked = deps.ai.budget.take(address);
        if (blocked) return html(res, 429, askPage(r, q, base, { mode: "owner", error: blocked }));
        try {
          const reply = await deps.ai.ask(systemPrompt(), `${recordsContext(r)}\n\nQuestion: ${q}`);
          const paragraphs = reply.text.split(/\n{2,}|\n/).map((x) => x.trim()).filter(Boolean).slice(0, 12);
          return html(res, 200, askPage(r, q, base, { mode: "owner", answer: { paragraphs, paymentTx: reply.paymentTx } }));
        } catch (e) {
          deps.ai.budget.giveBack(address);
          console.error(`ask-ai failed: ${e}`);
          return html(res, 502, askPage(r, q, base, { mode: "owner", error: "The AI service didn't answer just now. The answer above is from your records; try the AI again in a minute." }));
        }
      }

      const pageMatch = /^\/pot\/([^/]+)$/.exec(path);
      if (method === "GET" && pageMatch) {
        const r = POT_ID.test(pageMatch[1]) ? potRecords(deps.store.state, pageMatch[1]) : null;
        if (!r) return html(res, 404, notFoundPage());
        return html(res, 200, potPage(r, url.searchParams.get("new") === "1", ownsPot(r.pot, signedIn(req))));
      }

      const apiMatch = /^\/api\/pots\/([^/]+)$/.exec(path);
      if (method === "GET" && apiMatch) {
        const r = POT_ID.test(apiMatch[1]) ? potRecords(deps.store.state, apiMatch[1]) : null;
        if (!r) return json(res, 404, { error: "No such pot" });
        // Textile claim tokens are internal; never publish them.
        const conversions = r.conversions.map(({ claimToken: _c, ...rest }) => rest);
        return json(res, 200, { ...r, conversions });
      }

      if (path.startsWith("/api/")) return json(res, 404, { error: "Not found" });
      return html(res, 404, notFoundPage());
    } catch (e) {
      if (e instanceof TooLarge) return send(res, 413, "text/plain", "Request too large", { Connection: "close" });
      console.error(`web error: ${e}`);
      if (!res.headersSent) html(res, 500, messagePage("Something went wrong", "Please try again in a moment."));
    }
  };
}

export function startWeb(deps: WebDeps, port: number): Server {
  const server = createServer(createHandler(deps));
  server.listen(port, () => console.log(`Web: listening on port ${port}`));
  return server;
}
