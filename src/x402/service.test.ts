import assert from "node:assert/strict";
import { beforeEach, describe, it } from "node:test";
import type { MiddlewareHandler } from "hono";
import { getAddress, type Address } from "viem";
import { LIMITS, rateIncomeNgn } from "../people.js";
import { Store } from "../store.js";
import { potRecords } from "../web/records.js";
import { createX402App, SAVE_MY_TAX_PATH, x402Routes, type HumanProofVerifier } from "./service.js";

const MAIN = "0xa0ff0b3d5b4bf96ac285510775a93a7df5524b9d";
const TAX = "0x8384d60cda57f68bd24c62717d0ff976d7e32b98";
const OTHER = "0x1111111111111111111111111111111111111111";
const fakeDeposit = (i: number) => getAddress(`0x${(0xd000 + i).toString(16).padStart(40, "0")}`) as Address;

/** Signature string encodes who signs: "ok:<agentAddress>:<agentId>:<nullifier>" or "bad". */
const verifier: HumanProofVerifier & { calls: { body?: string; url: string }[] } = {
  calls: [],
  async verify(p) {
    this.calls.push({ body: p.body, url: p.url });
    const [kind, addr, id, nul] = p.signature.split(":");
    if (kind !== "ok") return { valid: false, error: "Agent not verified on-chain", agentAddress: "", agentId: 0n, nullifier: 0n, agentCount: 0n };
    return { valid: true, agentAddress: addr, agentId: BigInt(id), nullifier: BigInt(nul), agentCount: 2n };
  },
};
/** Stand-in for the x402 middleware: 402 unless an X-PAYMENT header is present. */
let paid = 0;
const fakePayment: MiddlewareHandler = async (c, next) => {
  if (!c.req.header("x-payment")) return c.json({ error: "payment required" }, 402);
  paid++;
  await next();
};

const A = { addr: "0x87585249BF10a32f4382b23aF574cDC3E6f40Aa8", id: "230", human: "777" };
const B = { addr: "0x2222222222222222222222222222222222222222", id: "231", human: "777" };
const STRANGER = { addr: "0x3333333333333333333333333333333333333333", id: "300", human: "999" };

let store: Store;
let app: ReturnType<typeof createX402App>;
let clock = Date.parse("2026-11-28T18:00:00Z");

function call(agent: typeof A | null, body: object, opts: { pay?: boolean; sig?: string } = {}) {
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (agent || opts.sig) {
    headers["x-self-agent-signature"] = opts.sig ?? `ok:${agent!.addr}:${agent!.id}:${agent!.human}`;
    headers["x-self-agent-timestamp"] = String(clock);
  }
  if (opts.pay) headers["x-payment"] = "signed";
  return app.request(`http://taxpot.test${SAVE_MY_TAX_PATH}`, { method: "POST", headers, body: JSON.stringify(body) });
}
const stream = (income: number, main = MAIN, tax = TAX) => ({ label: "Joel stream", income, main, tax });

beforeEach(() => {
  store = new Store(null);
  paid = 0;
  verifier.calls = [];
  app = createX402App({ store, derive: fakeDeposit, verifier, payment: fakePayment, now: () => clock });
});

describe("x402 save-my-tax: checks happen in order", () => {
  it("turns away an agent with no Self signature before asking for payment", async () => {
    const res = await call(null, stream(3_000_000));
    assert.equal(res.status, 403);
    assert.match((await res.json()).error, /Self Agent ID required/);
    assert.equal(store.state.pots.length, 0);
    assert.equal(paid, 0);
  });

  it("turns away an unverified agent, even if it tries to pay", async () => {
    const res = await call(null, stream(3_000_000), { sig: "bad", pay: true });
    assert.equal(res.status, 403);
    assert.match((await res.json()).error, /Agent not verified/);
    assert.equal(paid, 0);
    assert.equal(store.state.pots.length, 0);
  });

  it("checks the exact raw body and path the agent signed", async () => {
    await call(A, stream(3_000_000));
    assert.equal(verifier.calls[0].url, SAVE_MY_TAX_PATH);
    assert.equal(verifier.calls[0].body, JSON.stringify(stream(3_000_000)));
  });

  it("asks a verified agent to pay (402) and creates nothing until it does", async () => {
    const res = await call(A, stream(3_000_000));
    assert.equal(res.status, 402);
    assert.equal(store.state.pots.length, 0);
  });

  it("rejects bad input before payment", async () => {
    const res = await call(A, stream(3_000_000, MAIN, MAIN), { pay: true });
    assert.equal(res.status, 400);
    assert.equal(paid, 0);
  });

  it("answers 503 when x402 isn't configured", async () => {
    app = createX402App({ store, derive: fakeDeposit, verifier, payment: null });
    assert.equal((await call(A, stream(3_000_000), { pay: true })).status, 503);
  });
});

describe("x402 save-my-tax: one ledger per human", () => {
  it("serves a paid, verified agent: pot on the person's ledger at 11% for ₦3m", async () => {
    const res = await call(A, stream(3_000_000), { pay: true });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.depositAddress, fakeDeposit(0));
    assert.equal(body.person.agents, 1);
    assert.equal(body.person.combinedIncomeNgn, 3_000_000);
    assert.equal(body.person.ratePct, 11);
    const pot = store.state.pots[0];
    assert.equal(pot.personKey, "777");
    assert.equal(paid, 1);
  });

  it("a second agent of the same human shares the band: both pots move to 14.5% on ₦6m", async () => {
    await call(A, stream(3_000_000), { pay: true });
    const res = await call(B, stream(3_000_000), { pay: true });
    assert.equal(res.status, 201);
    const body = await res.json();
    assert.equal(body.person.agents, 2);
    assert.equal(body.person.combinedIncomeNgn, 6_000_000);
    assert.equal(body.person.ratePct, 14.5);
    for (const pot of store.state.pots) assert.equal(rateIncomeNgn(store.state, pot), 6_000_000);
    const page = potRecords(store.state, store.state.pots[0].id)!;
    assert.equal(page.ratePct.toFixed(1), "14.5");
    assert.equal(page.verifiedPerson?.agents, 2);
  });

  it("a different human keeps their own ledger", async () => {
    await call(A, stream(3_000_000), { pay: true });
    const body = await (await call(STRANGER, stream(3_000_000, OTHER, TAX), { pay: true })).json();
    assert.equal(body.person.combinedIncomeNgn, 3_000_000);
    assert.equal(body.person.ratePct, 11);
  });

  it("calling again from the same agent updates its income instead of making a new pot", async () => {
    await call(A, stream(3_000_000), { pay: true });
    const res = await call(A, stream(5_000_000), { pay: true });
    assert.equal(res.status, 200);
    assert.equal(store.state.pots.length, 1);
    assert.equal((await res.json()).person.ratePct, 13.8);
  });

  it("refuses to change an agent's wallets (409), before payment", async () => {
    await call(A, stream(3_000_000), { pay: true });
    const before = paid;
    const res = await call(A, stream(3_000_000, OTHER, TAX), { pay: true });
    assert.equal(res.status, 409);
    assert.equal(paid, before);
  });
});

describe("x402 save-my-tax: per-person limits shared by all their agents", () => {
  it(`caps streams at ${LIMITS.streamsPerPerson} per person`, async () => {
    for (let i = 0; i < LIMITS.streamsPerPerson; i++) {
      const agent = { addr: getAddress(`0x${(0xa0 + i).toString(16).padStart(40, "0")}`), id: String(400 + i), human: "555" };
      assert.equal((await call(agent, stream(1_000_000), { pay: true })).status, 201);
    }
    const extra = { addr: "0x4444444444444444444444444444444444444444", id: "499", human: "555" };
    assert.equal((await call(extra, stream(1_000_000), { pay: true })).status, 429);
  });

  it(`caps calls at ${LIMITS.callsPerDay} per person per 24h, across agents, then resets`, async () => {
    for (let i = 0; i < LIMITS.callsPerDay; i++) {
      const who = i % 2 ? A : B;
      assert.ok([200, 201].includes((await call(who, stream(3_000_000), { pay: true })).status));
    }
    const before = paid;
    const res = await call(A, stream(3_000_000), { pay: true });
    assert.equal(res.status, 429);
    assert.equal(paid, before, "refused before payment");
    clock += 24 * 60 * 60 * 1000 + 1;
    assert.equal((await call(A, stream(3_000_000), { pay: true })).status, 200);
  });
});

describe("x402 route config", () => {
  it("prices in exact USD₮ units, never the $ shorthand", () => {
    const r = x402Routes("0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7")[`POST ${SAVE_MY_TAX_PATH}`].accepts[0];
    assert.equal(r.network, "eip155:42220");
    assert.equal(r.price.amount, "10000");
    assert.equal(r.price.asset, "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e");
    assert.equal(r.price.extra.name, "Tether USD");
    assert.equal(r.payTo, "0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7");
  });
});
