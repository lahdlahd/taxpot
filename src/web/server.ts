/**
 * TaxPot's web server: setup page, per-pot records, JSON API and health. Node's http module only.
 *
 *   GET  /               setup page (fields can be prefilled from the query string, e.g. from the calculator)
 *   GET  /calculator     free public 2026 tax calculator (query: income + deductions)
 *   POST /pots           create a pot from the form, then redirect to its records page
 *   GET  /pot/:id        records page
 *   POST /api/pots       create a pot (JSON)
 *   GET  /api/pots/:id   records (JSON)
 *   GET  /health         agent status (JSON)
 *   GET  /agent.json     ERC-8004 registration card
 */
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { getRequestListener } from "@hono/node-server";
import type { Address } from "viem";
import { createPot, PotInputError, type PotInput } from "../pots.js";
import type { Pot, Store } from "../store.js";
import { calculatorPage, homePage, messagePage, notFoundPage, potPage, type FormValues } from "./html.js";
import { DEDUCTION_FIELDS, DeductionInputError, estimate, parseDeductions } from "../tax/deductions.js";
import { MAX_INCOME_NGN } from "../pots.js";
import { potRecords } from "./records.js";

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
}

/** Adapts a Hono app (the x402 service) to Node's http handler. */
export const honoListener = (fetch: (r: Request) => Response | Promise<Response>) => getRequestListener(fetch);

const MAX_BODY = 8 * 1024;
const POT_ID = /^pot_[a-z0-9]{4,32}$/;

const SECURITY_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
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

/** Form values from a query string (only known fields, length-limited). */
function formFromQuery(q: URLSearchParams): FormValues {
  const out: Record<string, string> = {};
  for (const k of ["label", "income", "main", "tax", ...DEDUCTION_FIELDS.map((f) => f.key)]) {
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

  return async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    try {
      const url = new URL(req.url ?? "/", "http://localhost");
      const path = url.pathname.replace(/\/+$/, "") || "/";
      const method = req.method ?? "GET";

      if (path.startsWith("/x402/")) {
        if (deps.x402) return void (await deps.x402(req, res));
        return json(res, 404, { error: "Not found" });
      }

      if (method === "GET" && path === "/") return html(res, 200, homePage(formFromQuery(url.searchParams)));

      if (method === "GET" && path === "/calculator") {
        const values = formFromQuery(url.searchParams);
        if (!values.income) return html(res, 200, calculatorPage(values, null));
        const income = Number(values.income.replace(/[_,\s₦]/g, ""));
        if (!Number.isFinite(income) || income < 0 || income > MAX_INCOME_NGN) {
          return html(res, 400, calculatorPage(values, null, "Enter your yearly income as a whole number of naira, e.g. 5000000."));
        }
        try {
          return html(res, 200, calculatorPage(values, estimate(income, parseDeductions(values))));
        } catch (e) {
          if (e instanceof DeductionInputError) return html(res, 400, calculatorPage(values, null, e.message));
          throw e;
        }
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
        if ("error" in r) return html(res, r.code, homePage(form, r.error));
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

      const pageMatch = /^\/pot\/([^/]+)$/.exec(path);
      if (method === "GET" && pageMatch) {
        const r = POT_ID.test(pageMatch[1]) ? potRecords(deps.store.state, pageMatch[1]) : null;
        if (!r) return html(res, 404, notFoundPage());
        return html(res, 200, potPage(r, url.searchParams.get("new") === "1"));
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
