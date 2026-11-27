/** Lists every pot with totals, pending tax and recent activity. Usage: npm run pot:list */
import { formatUnits } from "viem";
import { Store } from "../src/store.js";

const u = (s: string) => formatUnits(BigInt(s), 6);
const tx = (h?: string) => (h && h.startsWith("0x") && h.length === 66 ? `https://celoscan.io/tx/${h}` : h ?? "-");
const store = new Store();
if (store.state.pots.length === 0) console.log("No pots yet. Create one with npm run pot:create.");
for (const p of store.state.pots) {
  console.log(`\n${p.label} (${p.id}) — deposit ${p.depositAddress}, income ₦${p.projectedIncomeNgn.toLocaleString("en-NG")}`);
  console.log(`  swept ${u(p.totals.sweptUsdt)} USD₮ | forwarded ${u(p.totals.forwardedUsdt)} USD₮ | tax set aside ${u(p.totals.taxUsdt)} USD₮ | saved ${u(p.totals.cngnSaved)} cNGN | pending ${u(p.pendingTaxUsdt)} USD₮`);
  for (const s of store.state.sweeps.filter((x) => x.potId === p.id)) {
    console.log(`  payment ${s.id} [${s.status}] ${u(s.sweptUsdt)} USD₮ → tax ${u(s.taxUsdt)}, forward ${u(s.forwardUsdt)}`);
    console.log(`     sweep   ${tx(s.sweepTx)}\n     forward ${tx(s.forwardTx)}${s.error ? `\n     error ${s.error}` : ""}`);
  }
  for (const c of store.state.conversions.filter((x) => x.potId === p.id)) {
    console.log(`  conversion ${c.id} [${c.status}] ${u(c.sellUsdt)} USD₮ → ${c.cngnOut ? u(c.cngnOut) : "?"} cNGN${c.ngnPerUsd ? ` @ ₦${c.ngnPerUsd.toFixed(2)}` : ""}${c.reason ? ` (${c.reason})` : ""}`);
    if (c.swapTx) console.log(`     swap ${tx(c.swapTx)}\n     pay  ${tx(c.payTx)}`);
  }
}
