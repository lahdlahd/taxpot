import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";
import { getAddress, type Address } from "viem";
import { Store } from "../store.js";
import { createHandler, type AgentStatus, type WebDeps } from "./server.js";
import { AiBudget } from "../ai.js";
import { Auth } from "../auth.js";
import { verifyMessage } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const MAIN = "0xa0ff0b3d5b4bf96ac285510775a93a7df5524b9d";
const TAX = "0x8384d60cda57f68bd24c62717d0ff976d7e32b98";
const fakeDeposit = (i: number) => getAddress(`0x${(0xd000 + i).toString(16).padStart(40, "0")}`) as Address;
const status: AgentStatus = {
  startedAt: "2026-11-27T00:00:00.000Z",
  agentAddress: "0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7",
  tag: "celo_test",
  floatUsdt: "0.48",
  lastTickAt: null,
  lastTickError: null,
};

let store: Store;
let server: Server;
let base: string;
let handler: ReturnType<typeof createHandler>;
function fresh(maxPots = 300, createsPerHour = 5, auth: Auth | null = null, ai: WebDeps["ai"] = null) {
  store = new Store(null);
  handler = createHandler({ store, derive: fakeDeposit, status: () => status, maxPots, createsPerHour, auth, ai });
}

function form(fields: Record<string, string>, ip = "1.1.1.1") {
  return fetch(`${base}/pots`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded", "X-Forwarded-For": ip },
    body: new URLSearchParams(fields).toString(),
  });
}
const good = { label: "Amaka", income: "5,000,000", main: MAIN, tax: TAX };

before(async () => {
  server = createServer((req, res) => handler(req, res));
  await new Promise<void>((r) => server.listen(0, r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());
beforeEach(() => fresh());

describe("web: setup page", () => {
  it("landing page explains the product and links to the app, without the form", async () => {
    const res = await fetch(base);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /Get paid in USD₮\. Your tax <em>saves itself<\/em> in naira\./);
    assert.match(body, /id="how"/);
    assert.match(body, /href="\/dashboard">Open the app/);
    assert.match(body, /href="\/calculator"/);
    assert.match(body, /₦86,400/);
    assert.doesNotMatch(body, /<form method="post" action="\/pots">/);
    assert.match(body, /<script src="\/static\/ui\.js"><\/script>/);
  });

  it("old prefilled links on / redirect to /new, keeping the query", async () => {
    const res = await fetch(`${base}/?main=0xabc&income=5000000`, { redirect: "manual" });
    assert.equal(res.status, 303);
    assert.equal(res.headers.get("location"), "/new?main=0xabc&income=5000000");
  });

  it("serves the design-system assets and QR codes", async () => {
    const font = await fetch(`${base}/static/fonts/inter-latin.woff2`);
    assert.equal(font.status, 200);
    assert.equal(font.headers.get("content-type"), "font/woff2");
    assert.equal((await fetch(`${base}/static/ui.js`)).status, 200);
    assert.equal((await fetch(`${base}/static/../server.ts`)).status, 404);
    const qr = await fetch(`${base}/qr/${MAIN}.svg`);
    assert.equal(qr.status, 200);
    assert.equal(qr.headers.get("content-type"), "image/svg+xml");
    assert.match(await qr.text(), /^<svg/);
    assert.equal((await fetch(`${base}/qr/0x1234.svg`)).status, 404);
  });

  it("serves the form with the notices", async () => {
    const res = await fetch(`${base}/new`);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /<form class="card" method="post" action="\/pots"/);
    assert.match(res.headers.get("content-security-policy") ?? "", /font-src 'self'/);
    assert.match(body, /Not tax advice/);
    assert.match(body, /briefly holds your money/);
    assert.match(res.headers.get("content-security-policy") ?? "", /default-src 'none'/);
  });

  it("creates a pot and redirects to its records page", async () => {
    const res = await form(good);
    assert.equal(res.status, 303);
    const pot = store.state.pots[0];
    assert.equal(res.headers.get("location"), `/pot/${pot.id}?new=1`);
    assert.equal(pot.projectedIncomeNgn, 5_000_000);
    assert.equal(pot.depositIndex, 0);
    assert.equal(pot.depositAddress, fakeDeposit(0));
    assert.equal(pot.mainWallet, getAddress(MAIN));
    assert.equal(store.state.nextDepositIndex, 1);

    const page = await (await fetch(`${base}/pot/${pot.id}?new=1`)).text();
    assert.match(page, /Your pot is ready/);
    assert.match(page, new RegExp(fakeDeposit(0)));
    assert.match(page, /13\.8%/);
  });

  it("rejects bad input, keeps what was typed, and creates nothing", async () => {
    const res = await form({ ...good, tax: MAIN, label: 'Ada "x"' });
    assert.equal(res.status, 400);
    const body = await res.text();
    assert.match(body, /separate tax-pot wallet/);
    assert.match(body, /value="Ada &quot;x&quot;"/);
    assert.equal(store.state.pots.length, 0);
  });

  it("refuses HTML in the name", async () => {
    const res = await form({ ...good, label: "<script>alert(1)</script>" });
    assert.equal(res.status, 400);
    assert.doesNotMatch(await res.text(), /<script>alert/);
  });

  it("limits pots per connection, without counting rejected attempts", async () => {
    await form({ ...good, income: "abc" });
    for (let i = 0; i < 5; i++) assert.equal((await form(good)).status, 303);
    assert.equal((await form(good)).status, 429);
    assert.equal((await form(good, "2.2.2.2")).status, 303);
    assert.equal(store.state.pots.length, 6);
  });

  it("stops at the pot cap", async () => {
    fresh(1);
    assert.equal((await form(good)).status, 303);
    assert.equal((await form(good, "3.3.3.3")).status, 429);
  });

  it("rejects oversized bodies", async () => {
    const res = await form({ ...good, label: "x".repeat(10_000) });
    assert.equal(res.status, 413);
  });
});

describe("web: records", () => {
  function seed() {
    store.state.pots.push({
      id: "pot_test1",
      label: "JoelTest",
      projectedIncomeNgn: 5_000_000,
      mainWallet: getAddress(MAIN),
      taxWallet: getAddress(TAX),
      depositIndex: 0,
      depositAddress: fakeDeposit(0),
      personKey: null,
      pendingTaxUsdt: "0",
      totals: { sweptUsdt: "10180000", forwardedUsdt: "8775160", taxUsdt: "1404840", cngnSaved: "2024316705" },
      createdAt: "2026-11-27T14:00:00.000Z",
    });
    store.state.sweeps.push({
      id: "sw_1",
      potId: "pot_test1",
      status: "done",
      sweptUsdt: "10180000",
      taxUsdt: "1404840",
      forwardUsdt: "8775160",
      sweepTx: "0x8f5f80fde585b0f8506c4be090c96c48ba9b7c84aae4f553b25999a087fdc302",
      forwardTx: "0x66f2e5a01642326766f3bda8688fa67b7098ff34a79ac5d130c2894946d3ec7f",
      createdAt: "2026-11-27T14:01:00.000Z",
      updatedAt: "2026-11-27T14:01:10.000Z",
    });
    store.state.conversions.push({
      id: "cv_1",
      potId: "pot_test1",
      status: "done",
      sellUsdt: "1404840",
      rfqId: "rfq_x",
      claimToken: "SECRET-CLAIM",
      swapTx: "0x8b309f85d003d12a1a133df5cef96ba11c3866f2efe9533d1649411ab7b0856a",
      cngnOut: "2024316705",
      ngnPerUsd: 1440.96,
      payTx: "resumed",
      createdAt: "2026-11-27T14:01:05.000Z",
      updatedAt: "2026-11-27T14:01:12.000Z",
    });
  }

  it("shows totals, the year summary and Celoscan proof links", async () => {
    seed();
    const page = await (await fetch(`${base}/pot/pot_test1`)).text();
    assert.match(page, /\$10\.18/);
    assert.match(page, /2,024\.32 cNGN/);
    assert.match(page, /Estimated tax for 2026: <b>₦690,000<\/b>/);
    assert.match(page, /You're on track/);
    assert.match(page, /celoscan\.io\/tx\/0x8f5f80fd/);
    assert.match(page, /celoscan\.io\/tx\/0x8b309f85/);
    assert.doesNotMatch(page, /tx\/resumed/);
    assert.doesNotMatch(page, /Your pot is ready/);
  });

  it("returns JSON records without Textile claim tokens", async () => {
    seed();
    const res = await fetch(`${base}/api/pots/pot_test1`);
    assert.equal(res.status, 200);
    const text = await res.text();
    assert.doesNotMatch(text, /SECRET-CLAIM/);
    assert.equal(JSON.parse(text).year.projectedTaxNgn, 690_000);
  });

  it("404s unknown and malformed pot ids", async () => {
    assert.equal((await fetch(`${base}/pot/pot_nope1`)).status, 404);
    assert.equal((await fetch(`${base}/pot/..%2F..%2Fetc`)).status, 404);
    assert.equal((await fetch(`${base}/api/pots/pot_nope1`)).status, 404);
  });
});

describe("web: Ask TaxPot", () => {
  it("answers from the pot's records, escapes the question, and 404s unknown pots", async () => {
    const res = await form(good);
    const pot = store.state.pots[0];
    const page = await (await fetch(`${base}/pot/${pot.id}/ask?q=${encodeURIComponent("Can I claim my rent of 1.2m? <b>x</b>")}`)).text();
    assert.match(page, /20% of the rent you pay/);
    assert.match(page, /&lt;b&gt;x&lt;\/b&gt;/);
    assert.match(page, /Estimates only, not tax advice/);
    assert.equal(res.status, 303);
    assert.match(await (await fetch(`${base}/pot/${pot.id}`)).text(), /<h2>Ask TaxPot<\/h2>/);
    assert.equal((await fetch(`${base}/pot/pot_nope99/ask?q=hi`)).status, 404);
  });
});

describe("web: API and health", () => {
  it("creates a pot over JSON", async () => {
    const res = await fetch(`${base}/api/pots`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ label: "Bot", income: 3_830_000, main: MAIN, tax: TAX }),
    });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.depositAddress, fakeDeposit(0));
    assert.equal(body.records, `/pot/${body.id}`);
  });

  it("reports agent status", async () => {
    const body = await (await fetch(`${base}/health`)).json();
    assert.equal(body.ok, true);
    assert.equal(body.agentAddress, status.agentAddress);
    assert.equal(body.floatUsdt, "0.48");
  });

  it("serves the ERC-8004 card", async () => {
    const body = await (await fetch(`${base}/agent.json`)).json();
    assert.equal(body.registrations[0].agentId, 10160);
    assert.equal(body.x402Support, true);
  });

  it("lists every public page in the card's services, and each one is served", async () => {
    const body = await (await fetch(`${base}/agent.json`)).json();
    const names = body.services.map((s: { name: string }) => s.name);
    for (const n of ["web", "calculator", "signin", "dashboard", "x402", "source"]) assert.ok(names.includes(n), n);
    const live = "https://taxpot-production.up.railway.app";
    for (const s of body.services as { name: string; endpoint: string }[]) {
      if (s.name === "source" || s.name === "x402") continue;
      assert.ok(s.endpoint.startsWith(live), s.name);
      const res = await fetch(base + (s.endpoint.slice(live.length) || "/"), { redirect: "manual" });
      assert.ok(res.status === 200 || res.status === 303 || res.status === 302, `${s.name} → ${res.status}`);
    }
  });
});

describe("store: deposit index floor", () => {
  it("never hands out an index below DEPOSIT_INDEX_START", () => {
    process.env.DEPOSIT_INDEX_START = "100";
    try {
      assert.equal(new Store(null).state.nextDepositIndex, 100);
    } finally {
      delete process.env.DEPOSIT_INDEX_START;
    }
    assert.equal(new Store(null).state.nextDepositIndex, 0);
  });
});

describe("web: calculator and deductions", () => {
  it("shows the 2026 tax band by band, after rent relief and pension", async () => {
    const res = await fetch(`${base}/calculator?income=5000000&rentPaidNgn=1500000&pensionNgn=400000`);
    assert.equal(res.status, 200);
    const page = await res.text();
    // Chargeable = 5,000,000 − 300,000 rent relief − 400,000 pension = 4,300,000 → 330,000 + 18% × 1,300,000 = 564,000.
    assert.match(page, /Your 2026 tax: ₦564,000/);
    assert.match(page, /−₦300,000/);
    assert.match(page, /Chargeable income<\/td><td class="num">₦4,300,000/);
    assert.match(page, /11\.3% of your income/);
    assert.match(page, /href="\/new\?income=5000000&amp;rentPaidNgn=1500000&amp;pensionNgn=400000"/);
  });

  it("caps rent relief at ₦500,000", async () => {
    const page = await (await fetch(`${base}/calculator?income=10000000&rentPaidNgn=4000000`)).text();
    assert.match(page, /−₦500,000/);
  });

  it("works with no input and rejects nonsense", async () => {
    assert.equal((await fetch(`${base}/calculator`)).status, 200);
    assert.equal((await fetch(`${base}/calculator?income=abc`)).status, 400);
    assert.equal((await fetch(`${base}/calculator?income=5000000&rentPaidNgn=-5`)).status, 400);
  });

  it("prefills the setup form from the calculator's link", async () => {
    const page = await (await fetch(`${base}/new?income=5000000&rentPaidNgn=1500000`)).text();
    assert.match(page, /id="income" name="income"[^>]*value="5000000"/);
    assert.match(page, /id="rentPaidNgn" name="rentPaidNgn"[^>]*value="1500000"/);
  });

  it("creates a pot with deductions, and its rate reflects them", async () => {
    const res = await form({ ...good, rentPaidNgn: "1,500,000", pensionNgn: "400000" });
    assert.equal(res.status, 303);
    const pot = store.state.pots[0];
    assert.deepEqual(pot.deductions, { rentPaidNgn: 1_500_000, pensionNgn: 400_000 });
    const page = await (await fetch(`${base}/pot/${pot.id}`)).text();
    assert.match(page, /11\.3%/);
    assert.match(page, /How your rate is worked out/);
  });

  it("rejects a bad deduction without creating a pot", async () => {
    const res = await form({ ...good, workExpensesNgn: "lots" });
    assert.equal(res.status, 400);
    assert.match(await res.text(), /Work expenses: enter a whole number/);
    assert.equal(store.state.pots.length, 0);
  });
});

describe("web: wallet sign-in and My pots", () => {
  const owner = privateKeyToAccount(generatePrivateKey());
  const stranger = privateKeyToAccount(generatePrivateKey());
  const auth = () => new Auth("s".repeat(40), (address, message, signature) => verifyMessage({ address, message, signature }));

  async function signIn(account = owner): Promise<string> {
    const host = new URL(base).host;
    const c = await fetch(`${base}/auth/challenge`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ address: account.address }) });
    assert.equal(c.status, 200);
    const { message } = await c.json();
    assert.match(message, new RegExp(`^${host.replace(".", "\\.")} wants you to sign in`));
    const v = await fetch(`${base}/auth/verify`, { method: "POST", headers: { "content-type": "application/json", origin: base }, body: JSON.stringify({ message, signature: await account.signMessage({ message }) }) });
    assert.equal(v.status, 200);
    const cookie = v.headers.get("set-cookie")!;
    assert.match(cookie, /HttpOnly; SameSite=Lax/);
    return cookie.split(";")[0];
  }

  async function makePot(main: string, label: string) {
    const res = await form({ ...good, main, label }, `9.9.9.${label.length}`);
    assert.equal(res.status, 303);
    return store.state.pots.find((p) => p.label === label)!;
  }

  it("app pages: each feature has its own page, signed in; signed out goes to Connect wallet", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const cookie = await signIn();
    const get = async (path: string) => {
      const r = await fetch(`${base}${path}`, { headers: { cookie } });
      assert.equal(r.status, 200, path);
      return r.text();
    };
    const dash = await get("/dashboard");
    assert.match(dash, /aria-current="page"[^>]*>.*Dashboard/s);
    assert.match(dash, /Am I on track\?/);
    assert.match(dash, /Quick actions/);
    assert.match(dash, /class="bottomnav"/);
    assert.match(dash, /action="\/auth\/signout"/);
    for (const [path, text] of [
      ["/dashboard/pots", /Deposit address/],
      ["/dashboard/payments", /No payments yet/],
      ["/dashboard/invoices", /No invoices yet/],
      ["/dashboard/deductions", /Keep receipts for every deduction you claim/],
      ["/dashboard/ask", /Suggested questions/],
      ["/dashboard/report", /Download PDF/],
      ["/dashboard/help", /How it works/],
      ["/dashboard/new", /<form class="card" method="post" action="\/pots"/],
      ["/calculator", /class="side"/],
    ] as const) assert.match(await get(path), text, path);
    // Main wallet prefilled with the signed-in wallet on Create a pot.
    assert.match(await get("/dashboard/new"), new RegExp(`id="main" name="main"[^>]*value="${owner.address}"`));
    // Ask answers from the pot's records.
    assert.match(await get(`/dashboard/ask?pot=${mine.id}&q=How%20much%20have%20I%20saved%3F`), /qa-q/);
    // Signed out: Connect wallet, then back to the page asked for.
    const out = await fetch(`${base}/dashboard/invoices`, { redirect: "manual" });
    assert.equal(out.headers.get("location"), "/signin?next=%2Fdashboard%2Finvoices");
    assert.match(await (await fetch(`${base}/signin?next=/dashboard/invoices`)).text(), /data-next="\/dashboard\/invoices"/);
    assert.match(await (await fetch(`${base}/signin?next=https://evil.test`)).text(), /data-next="\/dashboard"/);
    // Help works without signing in.
    assert.equal((await fetch(`${base}/dashboard/help`)).status, 200);
  });

  it("creates invoices from the Invoices page (pot chosen in the form), owners only", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const theirs = await makePot(stranger.address, "Theirs");
    const cookie = await signIn();
    const post = (body: Record<string, string>) =>
      fetch(`${base}/dashboard/invoices`, { method: "POST", redirect: "manual", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
    const res = await post({ pot: mine.id, clientName: "Kemi", description: "Brand refresh", amount: "25" });
    assert.equal(res.status, 303);
    const inv = store.state.invoices!.find((i) => i.clientName === "Kemi")!;
    assert.equal(res.headers.get("location"), `/dashboard/invoices?invoice=${inv.id}`);
    const page = await (await fetch(`${base}${res.headers.get("location")}`, { headers: { cookie } })).text();
    assert.match(page, /Kemi/);
    assert.match(page, new RegExp(`data-copy="http://[^"]+/i/${inv.id}"`));
    assert.equal((await post({ pot: theirs.id, clientName: "X", description: "Y", amount: "25" })).status, 404);
    assert.equal((await post({ pot: mine.id, clientName: "X", description: "Y", amount: "1" })).status, 400);
  });

  it("live estimate for the Deductions preview: read-only, validated", async () => {
    const ok = await fetch(`${base}/api/estimate?income=5000000&rentPaidNgn=1500000&pensionNgn=400000`);
    assert.equal(ok.status, 200);
    const j = await ok.json();
    assert.equal(j.annualTaxNgn, 564_000);
    assert.equal(Number(j.ratePct.toFixed(2)), 11.28);
    assert.match(j.html, /Chargeable income/);
    assert.equal((await fetch(`${base}/api/estimate?income=abc`)).status, 400);
    assert.equal((await fetch(`${base}/api/estimate?income=5000000&pensionNgn=-1`)).status, 400);
    assert.equal((await fetch(`${base}/static/deductions.js`)).status, 200);
  });

  it("saving deductions returns to the Deductions page with a confirmation", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const cookie = await signIn();
    const res = await fetch(`${base}/dashboard/pots/${mine.id}`, { method: "POST", redirect: "manual", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ income: "5000000", pensionNgn: "400000" }).toString() });
    assert.equal(res.headers.get("location"), `/dashboard/deductions?pot=${mine.id}&saved=1`);
    const page = await (await fetch(`${base}${res.headers.get("location")}`, { headers: { cookie } })).text();
    assert.match(page, /data-toast="Saved\./);
  });

  it("is off without SESSION_SECRET: the page says so and the API refuses", async () => {
    assert.match(await (await fetch(`${base}/signin`)).text(), /isn't switched on/);
    const r = await fetch(`${base}/auth/challenge`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
    assert.equal(r.status, 503);
  });

  it("serves the sign-in page with only its own script allowed", async () => {
    fresh(300, 5, auth());
    const res = await fetch(`${base}/signin`);
    assert.match(await res.text(), /<script src="\/static\/signin\.js"><\/script>/);
    assert.match(res.headers.get("content-security-policy")!, /script-src 'self'/);
    assert.equal((await fetch(`${base}/static/signin.js`)).status, 200);
  });

  it("signs in and shows every pot paid to the wallet, including ones made with just a link", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    await makePot(stranger.address, "Theirs");
    assert.equal((await fetch(`${base}/dashboard`, { redirect: "manual" })).headers.get("location"), "/signin");
    const cookie = await signIn();
    const page = await (await fetch(`${base}/dashboard`, { headers: { cookie } })).text();
    assert.match(page, /Mine/);
    assert.doesNotMatch(page, /Theirs/);
    assert.match(page, new RegExp(owner.address));
    const records = await (await fetch(`${base}/pot/${mine.id}`, { headers: { cookie } })).text();
    assert.match(records, /Update income and deductions/);
  });

  it("lets the owner update income and deductions; the rate follows", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const cookie = await signIn();
    const res = await fetch(`${base}/dashboard/pots/${mine.id}`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ income: "5000000", rentPaidNgn: "1500000", pensionNgn: "400000" }).toString(),
    });
    assert.equal(res.status, 303);
    assert.equal(mine.projectedIncomeNgn, 5_000_000);
    assert.deepEqual(mine.deductions, { rentPaidNgn: 1_500_000, pensionNgn: 400_000 });
    const page = await (await fetch(`${base}/pot/${mine.id}`)).text();
    assert.match(page, /11\.3%/);
  });

  it("refuses edits from someone else, from another site, or with bad input", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const theirCookie = await signIn(stranger);
    const post = (cookie: string, origin: string, body: Record<string, string>) =>
      fetch(`${base}/dashboard/pots/${mine.id}`, { method: "POST", redirect: "manual", headers: { cookie, origin, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
    assert.equal((await post(theirCookie, base, { income: "1" })).status, 404);
    const myCookie = await signIn();
    assert.equal((await post(myCookie, "https://evil.test", { income: "1" })).status, 403);
    // Wallet in-app browsers send "Origin: null": the Referer decides.
    const nullOrigin = (referer: string) =>
      fetch(`${base}/dashboard/pots/${mine.id}`, { method: "POST", redirect: "manual", headers: { cookie: myCookie, origin: "null", referer, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ income: "6000000" }).toString() });
    assert.equal((await nullOrigin("https://evil.test/x")).status, 403);
    assert.equal(mine.projectedIncomeNgn, 5_000_000);
    assert.equal((await nullOrigin(`${base}/dashboard`)).status, 303);
    assert.equal(mine.projectedIncomeNgn, 6_000_000);
    assert.equal((await post(myCookie, base, { income: "lots" })).status, 400);
    assert.equal(mine.projectedIncomeNgn, 6_000_000);
  });

  it("owner creates an invoice; the client page shows amount, address and a QR code", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const cookie = await signIn();
    const post = (path: string, body: Record<string, string>, c = cookie) =>
      fetch(`${base}${path}`, { method: "POST", redirect: "manual", headers: { cookie: c, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
    const res = await post(`/dashboard/pots/${mine.id}/invoices`, { clientName: "Bola Studios", description: "Logo design", amount: "150", dueDate: "2026-12-20" });
    assert.equal(res.status, 303);
    const inv = store.state.invoices![0];
    assert.equal(inv.amountUsdt, "150000000");
    assert.equal(inv.potId, mine.id);
    assert.notEqual(inv.depositAddress, mine.depositAddress);
    assert.match(res.headers.get("location")!, new RegExp(`invoice=${inv.id}`));
    const dash = await (await fetch(`${base}${res.headers.get("location")!.split("#")[0]}`, { headers: { cookie } })).text();
    assert.match(dash, new RegExp(`Send your client this link: http://[^ ]+/i/${inv.id}`));
    assert.match(dash, /Bola Studios/);
    const page = await (await fetch(`${base}/i/${inv.id}`)).text();
    assert.match(page, /Invoice from <b>Mine<\/b>/);
    assert.match(page, /Logo design/);
    assert.match(page, /\$150\.00/);
    assert.match(page, new RegExp(inv.depositAddress));
    assert.match(page, /<svg/);
    assert.match(page, new RegExp(`ethereum:0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e@42220/transfer\\?address=${inv.depositAddress}&amp;uint256=150000000`));
    assert.match(page, /Unpaid/);
    assert.match(page, /id="copy-address"/);
    assert.match(page, /<script src="\/static\/invoice\.js"><\/script>/);
    assert.equal((await fetch(`${base}/static/invoice.js`)).status, 200);
    // Cancel while unpaid.
    assert.equal((await post(`/dashboard/invoices/${inv.id}/cancel`, {})).status, 303);
    assert.match(await (await fetch(`${base}/i/${inv.id}`)).text(), /cancelled. Please don't pay it/);
  });

  it("refuses invoices from non-owners, bad amounts, and unknown links", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    const theirs = await signIn(stranger);
    const post = (cookie: string, body: Record<string, string>) =>
      fetch(`${base}/dashboard/pots/${mine.id}/invoices`, { method: "POST", redirect: "manual", headers: { cookie, origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body).toString() });
    assert.equal((await post(theirs, { clientName: "X", description: "Y", amount: "10" })).status, 404);
    const mineCookie = await signIn();
    const bad = await post(mineCookie, { clientName: "X", description: "Y", amount: "1" });
    assert.equal(bad.status, 400);
    assert.match(await bad.text(), /Invoices start at 2 USD₮/);
    assert.equal((await post(mineCookie, { clientName: "X", description: "Y", amount: "abc" })).status, 400);
    assert.equal(store.state.invoices?.length ?? 0, 0);
    assert.equal((await fetch(`${base}/i/inv_doesnotexist1234`)).status, 404);
    assert.equal((await fetch(`${base}/i/..%2Fx`)).status, 404);
  });

  it("year-end report: CSV and PDF for the owner, with clients, shares and proof links", async () => {
    fresh(300, 5, auth());
    const mine = await makePot(owner.address, "Mine");
    store.state.invoices = [{ id: "inv_reporttest123", potId: mine.id, clientName: "=Bola Studios", description: "Logo, 3 concepts", amountUsdt: "10000000", depositIndex: 9, depositAddress: fakeDeposit(9), createdAt: "2026-11-30T09:00:00Z" }];
    store.state.sweeps.push({ id: "sw_r", potId: mine.id, invoiceId: "inv_reporttest123", status: "done", sweptUsdt: "9980000", taxUsdt: "1377240", forwardUsdt: "8602760", sweepTx: "0x3fdc225dcca9193f7c790df2441669c07449084b8c4caf2daeffbb638b456dea", forwardTx: "0xfdf91317c152aa8e55d9c6b623c6394de4be6f53fba492ac6af33b5962c5c708", createdAt: "2026-11-30T19:30:00Z", updatedAt: "2026-11-30T19:30:10Z" });
    store.state.conversions.push({ id: "cv_r", potId: mine.id, status: "done", sellUsdt: "1377240", cngnOut: "1992889386", ngnPerUsd: 1447.02, swapTx: "0x30d61fd5d62f66b435b0101a2f1955606776269de39199b2cf529ece405000df", payTx: "0xb7267298beb0b8b014d6a51cfd414a91fdddf3d59e0157fe9a586fffff87ce12", createdAt: "2026-11-30T19:30:05Z", updatedAt: "2026-11-30T19:30:12Z" });
    assert.equal((await fetch(`${base}/dashboard/report.csv`, { redirect: "manual" })).status, 303);
    const cookie = await signIn();
    const csvRes = await fetch(`${base}/dashboard/report.csv?pot=all&year=2026`, { headers: { cookie } });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-disposition")!, /taxpot-2026-all-pots\.csv/);
    const csv = await csvRes.text();
    assert.match(csv, /Not a tax filing/);
    assert.match(csv, /payment,2026-11-30,Mine,'=Bola Studios,"Logo, 3 concepts",9\.98,1\.37724,8\.60276,13\.8,,,https:\/\/celoscan\.io\/tx\/0x3fdc/);
    assert.match(csv, /conversion_to_cngn,2026-11-30,Mine,,,,1\.37724,,,1447\.02,1992\.889386,https:\/\/celoscan\.io\/tx\/0x30d6/);
    assert.match(csv, /plan,,Mine,,"?income 5000000/);
    const pdfRes = await fetch(`${base}/dashboard/report.pdf?pot=${mine.id}`, { headers: { cookie } });
    assert.equal(pdfRes.status, 200);
    assert.equal(pdfRes.headers.get("content-type"), "application/pdf");
    const pdf = Buffer.from(await pdfRes.arrayBuffer());
    assert.equal(pdf.subarray(0, 5).toString(), "%PDF-");
    assert.ok(pdf.length > 2000);
    // Someone else's pot is not reachable.
    const theirs = await signIn(stranger);
    assert.equal((await fetch(`${base}/dashboard/report.pdf?pot=${mine.id}`, { headers: { cookie: theirs } })).status, 404);
    // Payments page labels the client.
    assert.match(await (await fetch(`${base}/pot/${mine.id}`)).text(), /=Bola Studios<span class="cell-sub">Logo, 3 concepts/);
  });

  it("Ask the AI: owners only, by POST; the answer is escaped and shows its x402 payment", async () => {
    const calls: string[] = [];
    let fail = false;
    const ai = {
      budget: new AiBudget(),
      ask: async (_s: string, user: string) => {
        calls.push(user);
        if (fail) throw new Error("down");
        return { text: "Rent relief is 20%.\n\n<script>x</script> Estimate only, not tax advice.", paymentTx: "0xfeed" };
      },
    };
    fresh(300, 5, auth(), ai);
    const mine = await makePot(owner.address, "Mine");
    const ownerCookie = await signIn();
    const visitor = await (await fetch(`${base}/pot/${mine.id}/ask?q=tell%20me%20a%20joke`)).text();
    assert.match(visitor, /sign in with the main wallet/);
    assert.doesNotMatch(visitor, /Ask the AI instead/);
    const ownerPage = await (await fetch(`${base}/pot/${mine.id}/ask?q=tell%20me%20a%20joke`, { headers: { cookie: ownerCookie } })).text();
    assert.match(ownerPage, /Ask the AI instead/);
    const post = (cookie: string | null, q: string) =>
      fetch(`${base}/pot/${mine.id}/ask-ai`, { method: "POST", headers: { ...(cookie ? { cookie } : {}), origin: base, "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ q }).toString() });
    assert.equal((await post(null, "hi")).status, 403);
    assert.equal((await post(await signIn(stranger), "hi")).status, 403);
    assert.equal(calls.length, 0, "nobody but the owner reaches the paid AI");
    const res = await post(ownerCookie, "Can I claim rent?");
    assert.equal(res.status, 200);
    const page = await res.text();
    assert.match(page, /Rent relief is 20%\./);
    assert.match(page, /&lt;script&gt;x&lt;\/script&gt;/);
    assert.match(page, /celoscan\.io\/tx\/0xfeed/);
    assert.match(calls[0], /Projected yearly income ₦5000000/);
    assert.match(calls[0], /Question: Can I claim rent\?/);
    assert.doesNotMatch(calls[0], new RegExp(owner.address, "i"), "no wallet addresses sent to the AI");
    fail = true;
    const down = await post(ownerCookie, "again?");
    assert.equal(down.status, 502);
    assert.match(await down.text(), /didn&#39;t answer just now/);
  });

  it("signs out", async () => {
    fresh(300, 5, auth());
    const res = await fetch(`${base}/auth/signout`, { method: "POST", redirect: "manual", headers: { cookie: await signIn() } });
    assert.match(res.headers.get("set-cookie")!, /Max-Age=0/);
  });
});
