import assert from "node:assert/strict";
import { test } from "node:test";
import { verifyMessage } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { Auth, AuthError, SESSION_COOKIE } from "./auth.js";

const SECRET = "x".repeat(40);
const check = (address: `0x${string}`, message: string, signature: `0x${string}`) => verifyMessage({ address, message, signature });
const wallet = privateKeyToAccount(generatePrivateKey());
const HOST = "taxpot.test";

test("a signed challenge signs the wallet in; the cookie proves it", async () => {
  const auth = new Auth(SECRET, check);
  const message = auth.challenge(wallet.address.toLowerCase(), HOST, "https");
  assert.match(message, /^taxpot\.test wants you to sign in with your Ethereum account:/);
  assert.match(message, /Chain ID: 42220/);
  assert.match(message, /free and sends no transaction/);
  const address = await auth.login(message, await wallet.signMessage({ message }), HOST);
  assert.equal(address, wallet.address);
  assert.equal(auth.read(`${SESSION_COOKIE}=${encodeURIComponent(auth.session(address))}`), wallet.address);
});

test("each challenge works once", async () => {
  const auth = new Auth(SECRET, check);
  const message = auth.challenge(wallet.address, HOST, "https");
  const sig = await wallet.signMessage({ message });
  await auth.login(message, sig, HOST);
  await assert.rejects(auth.login(message, sig, HOST), AuthError);
});

test("refuses another site, another signer, and expired challenges", async () => {
  let t = Date.parse("2026-12-01T12:00:00Z");
  const auth = new Auth(SECRET, check, () => t);
  const m1 = auth.challenge(wallet.address, HOST, "https");
  await assert.rejects(auth.login(m1, await wallet.signMessage({ message: m1 }), "evil.test"), /another site/);
  const m2 = auth.challenge(wallet.address, HOST, "https");
  const other = privateKeyToAccount(generatePrivateKey());
  await assert.rejects(auth.login(m2, await other.signMessage({ message: m2 }), HOST), /doesn't match this wallet/);
  const m3 = auth.challenge(wallet.address, HOST, "https");
  t += 5 * 60 * 1000 + 1;
  await assert.rejects(auth.login(m3, await wallet.signMessage({ message: m3 }), HOST), /expired/);
});

test("tampered or expired cookies are ignored", () => {
  let t = Date.parse("2026-12-01T12:00:00Z");
  const auth = new Auth(SECRET, check, () => t);
  const value = auth.session(wallet.address);
  const other = privateKeyToAccount(generatePrivateKey()).address;
  assert.equal(auth.read(`${SESSION_COOKIE}=${encodeURIComponent(value.replace(wallet.address, other))}`), null);
  assert.equal(new Auth("y".repeat(40), check, () => t).read(`${SESSION_COOKIE}=${encodeURIComponent(value)}`), null);
  t += 31 * 24 * 60 * 60 * 1000;
  assert.equal(auth.read(`${SESSION_COOKIE}=${encodeURIComponent(value)}`), null);
  assert.equal(auth.read(undefined), null);
});

test("refuses a short secret and a non-address", () => {
  assert.throws(() => new Auth("short", check));
  assert.throws(() => new Auth(SECRET, check).challenge("not-an-address", HOST, "https"), AuthError);
});
