import assert from "node:assert/strict";
import { test } from "node:test";
import { generatePrivateKey } from "viem/accounts";
import { AI_PER_ACCOUNT_PER_DAY, AiBudget, buyChat } from "./ai.js";

const USDC = "0xcebA9300f2b948710d2653dD7B07f33A8B32118C";
const USDT = "0x48065fbBE25f71C9282ddf5e1cD6D6A887483D5e";
const USAT = "0x0000000000000000000000000000000000000abc";
const PAY_TO = "0x20faAca5F980E29639A0FCC6dcA6988E18ed333B";

function offer(asset: string, name: string, amount = "10000") {
  return { scheme: "exact", network: "celo", maxAmountRequired: amount, asset, payTo: PAY_TO, resource: "https://gateway.usebuy.ai/cencori/v1/chat/completions", description: "Chat completion", mimeType: "application/json", maxTimeoutSeconds: 60, extra: { name, version: "1" } };
}

/** A v1 x402 seller like buy's gateway: 402 with three offers, then 200 once X-PAYMENT is sent. */
function fakeGateway(offers: object[], seen: { payment?: any; body?: any }) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const header = req.headers.get("x-payment");
    if (!header) return new Response(JSON.stringify({ x402Version: 1, error: "X-PAYMENT header is required", accepts: offers }), { status: 402, headers: { "content-type": "application/json" } });
    seen.payment = JSON.parse(Buffer.from(header, "base64").toString());
    seen.body = await req.json();
    const settled = Buffer.from(JSON.stringify({ success: true, transaction: "0xabc123", network: "celo", payer: "0x1" })).toString("base64");
    return new Response(JSON.stringify({ choices: [{ message: { content: "Yes, rent relief is 20% of rent, up to ₦500,000.\n\nEstimate only, not tax advice." } }] }), { status: 200, headers: { "content-type": "application/json", "x-payment-response": settled } });
  }) as typeof fetch;
}

test("pays buy's v1 offer in USD₮, not the USDC default, and returns the answer and payment", async () => {
  const seen: { payment?: any; body?: any } = {};
  const ask = buyChat(generatePrivateKey(), "https://gateway.usebuy.ai/cencori/v1/chat/completions", "maximo-atlas-1.5", fakeGateway([offer(USDC, "USDC"), offer(USDT, "Tether USD"), offer(USAT, "Tether America USD")], seen));
  const reply = await ask("system", "Can I claim my rent?");
  assert.match(reply.text, /rent relief is 20%/);
  assert.equal(reply.paymentTx, "0xabc123");
  assert.equal(seen.payment.x402Version, 1);
  assert.equal(seen.payment.network, "celo");
  assert.equal(seen.payment.payload.authorization.value, "10000");
  assert.equal(seen.payment.payload.authorization.to.toLowerCase(), PAY_TO.toLowerCase());
  assert.equal(seen.body.model, "maximo-atlas-1.5");
  assert.ok([256, 1024, 4096].includes(seen.body.max_tokens), "buy's Cencori service only accepts 256, 1024 or 4096");
  assert.equal(seen.body.messages[1].content, "Can I claim my rent?");
});

test("refuses to pay when the only USD₮ offer costs more than 2 cents", async () => {
  const seen: { payment?: any } = {};
  const ask = buyChat(generatePrivateKey(), "https://gateway.usebuy.ai/x", "m", fakeGateway([offer(USDC, "USDC"), offer(USDT, "Tether USD", "500000")], seen));
  await assert.rejects(ask("s", "q"));
  assert.equal(seen.payment, undefined);
});

test("budget: 10 a day per account, shared daily cap, give back on failure, resets next day", () => {
  let t = Date.parse("2026-12-02T10:00:00Z");
  const b = new AiBudget(() => t);
  for (let i = 0; i < AI_PER_ACCOUNT_PER_DAY; i++) assert.equal(b.take("0xA"), null);
  assert.match(b.take("0xA")!, /asked 10 AI questions today/);
  b.giveBack("0xA");
  assert.equal(b.take("0xA"), null);
  assert.equal(b.take("0xB"), null);
  t += 24 * 60 * 60 * 1000;
  assert.equal(b.take("0xA"), null);
});

/** The same seller speaking x402 v2: PAYMENT-REQUIRED header, CAIP-2 network, "amount". */
function fakeGatewayV2(offers: object[], seen: { payment?: any; body?: any }) {
  return (async (input: RequestInfo | URL, init?: RequestInit) => {
    const req = new Request(input, init);
    const header = req.headers.get("payment-signature") ?? req.headers.get("x-payment");
    if (!header) {
      const required = { x402Version: 2, error: "Payment required", resource: { url: "https://gateway.usebuy.ai/cencori/v1/chat/completions", description: "Chat completion", mimeType: "application/json" }, accepts: offers };
      return new Response("{}", { status: 402, headers: { "content-type": "application/json", "payment-required": Buffer.from(JSON.stringify(required)).toString("base64") } });
    }
    seen.payment = JSON.parse(Buffer.from(header, "base64").toString());
    seen.body = await req.json();
    const settled = Buffer.from(JSON.stringify({ success: true, transaction: "0xdef456", network: "eip155:42220", payer: "0x1" })).toString("base64");
    return new Response(JSON.stringify({ choices: [{ message: { content: "Answer v2." } }] }), { status: 200, headers: { "content-type": "application/json", "payment-response": settled } });
  }) as typeof fetch;
}
const offerV2 = (asset: string, name: string, amount = "10000") => ({ scheme: "exact", network: "eip155:42220", amount, asset, payTo: PAY_TO, maxTimeoutSeconds: 60, extra: { name, version: "1" } });

test("also pays a v2 gateway in USD₮ (buy has answered with both versions)", async () => {
  const seen: { payment?: any; body?: any } = {};
  const ask = buyChat(generatePrivateKey(), "https://gateway.usebuy.ai/cencori/v1/chat/completions", "maximo-atlas-1.5", fakeGatewayV2([offerV2(USDC, "USDC"), offerV2(USDT, "Tether USD")], seen));
  const reply = await ask("s", "q");
  assert.equal(reply.text, "Answer v2.");
  assert.equal(reply.paymentTx, "0xdef456");
  assert.equal(seen.payment.x402Version, 2);
  assert.equal(seen.payment.accepted.asset.toLowerCase(), USDT.toLowerCase());
  assert.equal(seen.payment.payload.authorization.value, "10000");
});

test("v2: refuses a USD₮ offer above 2 cents", async () => {
  const seen: { payment?: any } = {};
  const ask = buyChat(generatePrivateKey(), "https://gateway.usebuy.ai/x", "m", fakeGatewayV2([offerV2(USDT, "Tether USD", "500000")], seen));
  await assert.rejects(ask("s", "q"));
  assert.equal(seen.payment, undefined);
});
