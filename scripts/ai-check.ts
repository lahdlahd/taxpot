/**
 * One paid test of the buy AI service from the agent wallet (0.01 USD₮ over x402), to confirm the
 * request/response format before switching AI_ENABLED=yes on the host.
 *   npm run ai:check
 */
import "dotenv/config";
import { buyChat, systemPrompt } from "../src/ai.js";
import { agentPrivateKey } from "../src/lib/config.js";

const url = process.env.BUY_CHAT_URL ?? "https://gateway.usebuy.ai/cencori/v1/chat/completions";
const model = process.env.BUY_CHAT_MODEL ?? "maximo-atlas-1.5";
const ask = buyChat(agentPrivateKey(), url, model);
const reply = await ask(systemPrompt(), "Records: projected income ₦5,000,000; rent ₦1,500,000; pension ₦400,000.\n\nQuestion: Can I claim my rent, and how much tax will I pay in 2026?");
console.log("ANSWER:\n" + reply.text);
console.log(reply.paymentTx ? `\nx402 payment: https://celoscan.io/tx/${reply.paymentTx}` : "\n(no payment tx in the response header)");
