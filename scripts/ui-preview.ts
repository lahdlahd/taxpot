/**
 * Local UI preview with sample data (no chain, no keys): `npx tsx scripts/ui-preview.ts [port]`.
 * Pages: /, /new, /calculator?income=5000000&rentPaidNgn=1500000&pensionNgn=400000, /pot/pot_demo, /i/<id>.
 */
import { createServer } from "node:http";
import { getAddress, type Address } from "viem";
import { Store } from "../src/store.js";
import { createHandler } from "../src/web/server.js";
import { createInvoice } from "../src/invoices.js";
import { Auth } from "../src/auth.js";
import { writeFileSync } from "node:fs";

const derive = (i: number) => getAddress(`0x${(0xd000 + i).toString(16).padStart(40, "0")}`) as Address;
const store = new Store(null);
store.state.pots.push({
  id: "pot_demo",
  label: "Tunde Designs",
  projectedIncomeNgn: 5_000_000,
  mainWallet: getAddress("0x7ff5c4a1e2b3d4c5f6a7b8c9d0e1f2a3b4c58a87"),
  taxWallet: getAddress("0x8384d60cda57f68bd24c62717d0ff976d7e32b98"),
  depositIndex: 0,
  depositAddress: derive(0),
  personKey: null,
  pendingTaxUsdt: "0",
  deductions: { rentPaidNgn: 1_500_000, pensionNgn: 400_000 },
  totals: { sweptUsdt: "20960000", forwardedUsdt: "18594000", taxUsdt: "2366000", cngnSaved: "3408000000" },
  createdAt: "2026-11-27T14:00:00.000Z",
} as never);
store.state.nextDepositIndex = 1;
const inv = createInvoice(store, store.state.pots[0], { clientName: "Bola Studios", description: "Logo design, 3 concepts", amount: "11" }, derive);
const inv2 = createInvoice(store, store.state.pots[0], { clientName: "Kemi & Co", description: "Brand refresh", amount: "250", dueDate: "2026-12-20" }, derive);
store.state.sweeps.push(
  {
    id: "sw_1", potId: "pot_demo", status: "done", sweptUsdt: "9980000", taxUsdt: "1127000", forwardUsdt: "8853000",
    sweepTx: "0xac14000000000000000000000000000000000000000000000000000000a491", forwardTx: "0x5685000000000000000000000000000000000000000000000000000000050ba",
    createdAt: "2026-12-01T10:01:00.000Z", updatedAt: "2026-12-01T10:01:10.000Z",
  } as never,
  {
    id: "sw_2", potId: "pot_demo", invoiceId: inv.id, status: "done", sweptUsdt: "10980000", taxUsdt: "1238544", forwardUsdt: "9741456",
    sweepTx: "0xaad00d1f00000000000000000000000000000000000000000000000000c979", forwardTx: "0xd6ae5582000000000000000000000000000000000000000000000000000a9ca",
    createdAt: "2026-12-02T09:31:00.000Z", updatedAt: "2026-12-02T09:31:10.000Z",
  } as never,
);
store.state.conversions.push(
  {
    id: "cv_1", potId: "pot_demo", status: "done", sellUsdt: "1238544", rfqId: "r", swapTx: "0xa49237e3486b70956bbaf3d11b96576ca375a0c8af06c90203dbdc2ca0f0e581",
    cngnOut: "1784207356", ngnPerUsd: 1440.57, payTx: "0xe276d00a5c6ea2c93599fce44ba878e322a906351f6b99726fb022c8802e08d9",
    createdAt: "2026-12-02T09:31:05.000Z", updatedAt: "2026-12-02T09:31:12.000Z",
  } as never,
);
// Preview-only session for the demo wallet (never used outside this local script).
const auth = new Auth("p".repeat(40), async () => false);
writeFileSync("/tmp/preview-session.txt", auth.session(store.state.pots[0].mainWallet as Address));
const handler = createHandler({
  store,
  derive,
  auth,
  status: () => ({ startedAt: new Date().toISOString(), agentAddress: "0x4279AbE1374780b0725D2c3fA0540ED5e66b68F7", tag: "celo_preview", floatUsdt: "0.45", lastTickAt: null, lastTickError: null }),
});
const port = Number(process.argv[2] ?? 4310);
createServer((req, res) => handler(req, res)).listen(port, () => console.log(`preview on http://localhost:${port}  invoice /i/${inv.id}  unpaid /u/${inv2.id}`));
