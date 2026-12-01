import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { after, before, beforeEach, describe, it } from "node:test";
import { getAddress, type Address } from "viem";
import { Store } from "../store.js";
import { createHandler, type AgentStatus } from "./server.js";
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
function fresh(maxPots = 300, createsPerHour = 5, auth: Auth | null = null) {
  store = new Store(null);
  handler = createHandler({ store, derive: fakeDeposit, status: () => status, maxPots, createsPerHour, auth });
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
  it("serves the form with the notices", async () => {
    const res = await fetch(base);
    assert.equal(res.status, 200);
    const body = await res.text();
    assert.match(body, /<form method="post" action="\/pots">/);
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
    assert.match(page, /href="\/\?income=5000000&amp;rentPaidNgn=1500000&amp;pensionNgn=400000"/);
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
    const page = await (await fetch(`${base}/?income=5000000&rentPaidNgn=1500000`)).text();
    assert.match(page, /id="income" name="income"[^>]*value="5000000"/);
    assert.match(page, /<details open>/);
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

  it("signs out", async () => {
    fresh(300, 5, auth());
    const res = await fetch(`${base}/auth/signout`, { method: "POST", redirect: "manual", headers: { cookie: await signIn() } });
    assert.match(res.headers.get("set-cookie")!, /Max-Age=0/);
  });
});
