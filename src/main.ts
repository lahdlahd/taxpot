/**
 * TaxPot: one process runs the split agent and the web pages, sharing one state file.
 * Local: npm run agent   Hosted: node --import tsx src/main.ts (railway.json; started without npm so SIGTERM
 * reaches this process). Ctrl+C or SIGTERM stops after the current step; Railway allows 60 s (drainingSeconds).
 */
import { formatUnits } from "viem";
import { Engine } from "./engine/engine.js";
import { deriveDeposit, MainnetOps } from "./engine/mainnetOps.js";
import { publicClient, tokenBalance } from "./lib/chain.js";
import { agentPrivateKey, attributionTag, depositMnemonic, requireMainnetConfirmation } from "./lib/config.js";
import { defaultStatePath, Store } from "./store.js";
import { honoListener, startWeb, type AgentStatus } from "./web/server.js";
import { createX402App } from "./x402/service.js";
import { Auth } from "./auth.js";
import { AiBudget, buyChat } from "./ai.js";
import { livePayment, liveVerifier } from "./x402/live.js";

const POLL_MS = Number(process.env.POLL_MS ?? 10_000);
const PORT = Number(process.env.PORT ?? 3000);
const FLOAT_EVERY = 6; // refresh the float reading every 6 ticks (~1 minute)
const LOW_FLOAT = 50_000n; // 0.05 USD₮

requireMainnetConfirmation();
const mnemonic = depositMnemonic();
const tag = attributionTag();
const store = new Store();
const ops = new MainnetOps(agentPrivateKey(), mnemonic, tag);
const log = (m: string) => console.log(`${new Date().toISOString()} ${m}`);
const engine = new Engine(store, ops, log);

const status: AgentStatus = {
  startedAt: new Date().toISOString(),
  agentAddress: ops.agentAddress,
  tag,
  floatUsdt: null,
  lastTickAt: null,
  lastTickError: null,
};

const derive = (i: number) => deriveDeposit(mnemonic, i).address;
const x402App = createX402App({ store, derive, verifier: liveVerifier(), payment: livePayment(ops.agentAddress) });

// Wallet sign-in needs SESSION_SECRET (32+ random characters, set by the operator). Signatures are checked
// with the chain, so smart-contract wallets (ERC-1271) work as well as ordinary ones.
const secret = (process.env.SESSION_SECRET ?? "").trim();
const auth = secret
  ? new Auth(secret, (address, message, signature) => publicClient.verifyMessage({ address, message, signature }))
  : null;
if (!auth) log("SESSION_SECRET not set: wallet sign-in is off (records links still work).");

// Paid AI answers via buy (x402, USD₮ from the agent wallet). Off unless AI_ENABLED=yes.
const ai =
  process.env.AI_ENABLED === "yes"
    ? {
        ask: buyChat(agentPrivateKey(), process.env.BUY_CHAT_URL ?? "https://gateway.usebuy.ai/cencori/v1/chat/completions", process.env.BUY_CHAT_MODEL ?? "maximo-atlas-1.3"),
        budget: new AiBudget(),
      }
    : null;
log(ai ? "Ask TaxPot AI: on (buy, x402, USD₮)" : "Ask TaxPot AI: off (AI_ENABLED != yes); record-based answers still work");

const server = startWeb(
  {
    store,
    derive,
    x402: honoListener(x402App.fetch),
    auth,
    ai,
    status: () => status,
    maxPots: Number(process.env.MAX_POTS ?? 300),
    createsPerHour: Number(process.env.CREATES_PER_HOUR ?? 5),
  },
  PORT,
);

log(`TaxPot agent ${ops.agentAddress} | tag ${tag} | block ${await publicClient.getBlockNumber()}`);
log(`State: ${defaultStatePath()} | pots: ${store.state.pots.length} | next deposit index: ${store.state.nextDepositIndex}`);

// Safety net: a stray rejected promise is logged, not fatal. Money steps are proven on-chain on the
// next tick, so carrying on is safe; a truly broken process still exits via uncaughtException.
process.on("unhandledRejection", (e) => log(`unhandled rejection (continuing): ${e instanceof Error ? e.stack ?? e.message : String(e)}`));

let stopping = false;
for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    if (stopping) return;
    stopping = true;
    log(`${sig}: stopping after the current step ...`);
  });
}

for (let n = 0; !stopping; n++) {
  if (n % FLOAT_EVERY === 0) {
    try {
      const f = await tokenBalance("USDT", ops.agentAddress);
      status.floatUsdt = formatUnits(f, 6);
      if (f < LOW_FLOAT) log("WARNING: agent float below 0.05 USD₮; top it up so forwards and conversions can pay gas.");
    } catch (e) {
      log(`float check failed: ${e}`);
    }
  }
  try {
    await engine.tick();
    status.lastTickError = null;
  } catch (e) {
    status.lastTickError = String(e).slice(0, 300);
    log(`tick error: ${e}`);
  }
  status.lastTickAt = new Date().toISOString();
  for (let waited = 0; waited < POLL_MS && !stopping; waited += 500) await new Promise((r) => setTimeout(r, 500));
}
log("stopped cleanly");
server.close();
process.exit(0);
