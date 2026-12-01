/**
 * Year-end tax savings report (M7): every payment, client, job, share set aside, conversion to cNGN,
 * deductions claimed and estimated tax, with a Celoscan proof link per line. CSV and PDF.
 * "Tax savings record, not a tax filing."
 */
import PDFDocument from "pdfkit";
import type { Address } from "viem";
import { potsOwnedBy } from "./account.js";
import { findInvoice } from "./invoices.js";
import type { State } from "./store.js";
import { potRecords, usd, type PotRecords } from "./web/records.js";

const SCAN = "https://celoscan.io/tx/";
const proof = (h?: string) => (h && h.startsWith("0x") ? SCAN + h : "");

export interface ReportPayment {
  date: string;
  client: string;
  job: string;
  receivedUsd: number;
  taxUsd: number;
  forwardedUsd: number;
  sharePct: number;
  sweepProof: string;
  forwardProof: string;
}
export interface ReportConversion {
  date: string;
  soldUsd: number;
  cngn: number;
  ngnPerUsd: number | null;
  swapProof: string;
  payProof: string;
}
export interface ReportPot {
  records: PotRecords;
  payments: ReportPayment[];
  conversions: ReportConversion[];
}
export interface Report {
  owner: Address;
  year: number;
  generatedAt: string;
  pots: ReportPot[];
}

export function buildReport(s: State, owner: Address, potId: string | "all", year: number, now = new Date()): Report {
  const pots = potsOwnedBy(s, owner).filter((p) => potId === "all" || p.id === potId);
  const inYear = (iso: string) => new Date(iso).getUTCFullYear() === year;
  return {
    owner,
    year,
    generatedAt: now.toISOString(),
    pots: pots.map((pot) => {
      const records = potRecords(s, pot.id)!;
      const payments = records.payments
        .filter((x) => x.status === "done" && inYear(x.createdAt))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((x) => {
          const inv = x.invoiceId ? findInvoice(s, x.invoiceId) : undefined;
          const received = usd(x.sweptUsdt);
          return {
            date: x.createdAt.slice(0, 10),
            client: inv?.clientName ?? "",
            job: inv?.description ?? "",
            receivedUsd: received,
            taxUsd: usd(x.taxUsdt),
            forwardedUsd: usd(x.forwardUsdt),
            sharePct: received > 0 ? (usd(x.taxUsdt) / received) * 100 : 0,
            sweepProof: proof(x.sweepTx),
            forwardProof: proof(x.forwardTx),
          };
        });
      const conversions = records.conversions
        .filter((c) => c.status === "done" && inYear(c.createdAt))
        .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        .map((c) => ({
          date: c.createdAt.slice(0, 10),
          soldUsd: usd(c.sellUsdt),
          cngn: c.cngnOut ? usd(c.cngnOut) : 0,
          ngnPerUsd: c.ngnPerUsd ?? null,
          swapProof: proof(c.swapTx),
          payProof: proof(c.payTx),
        }));
      return { records, payments, conversions };
    }),
  };
}

const LABEL = "TaxPot tax savings record. Not a tax filing, not tax advice.";

function csvCell(v: string | number): string {
  const t = typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(6).replace(/0+$/, "").replace(/\.$/, "")) : v;
  // Neutralise spreadsheet formulas and quote everything that needs it.
  const safe = /^[=+\-@]/.test(t) ? `'${t}` : t;
  return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function reportCsv(r: Report): string {
  const rows: (string | number)[][] = [
    [`# ${LABEL}`],
    [`# Owner ${r.owner}, tax year ${r.year}, generated ${r.generatedAt}`],
    ["record", "date", "pot", "client", "job", "received_usdt", "tax_set_aside_usdt", "forwarded_usdt", "share_pct", "ngn_per_usd", "cngn", "proof_1", "proof_2"],
  ];
  for (const p of r.pots) {
    const label = p.records.pot.label;
    for (const x of p.payments) {
      rows.push(["payment", x.date, label, x.client, x.job, x.receivedUsd, x.taxUsd, x.forwardedUsd, Number(x.sharePct.toFixed(2)), "", "", x.sweepProof, x.forwardProof]);
    }
    for (const c of p.conversions) {
      rows.push(["conversion_to_cngn", c.date, label, "", "", "", c.soldUsd, "", "", c.ngnPerUsd ?? "", c.cngn, c.swapProof, c.payProof]);
    }
    const plan = p.records.plan;
    rows.push(["plan", "", label, "", `income ${plan.grossNgn}; deductions ${plan.deductionsNgn}; chargeable ${plan.chargeableNgn}; estimated tax ${plan.annualTaxNgn}; rate ${p.records.ratePct.toFixed(2)}%`]);
    for (const l of plan.lines) rows.push(["deduction", "", label, "", `${l.label}: entered ${l.enteredNgn}, claimed ${l.claimedNgn}`]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n") + "\n";
}

const ngn = (n: number) => `NGN ${Math.round(n).toLocaleString("en-NG")}`;
const usdt = (n: number) => `${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 6 })} USDT`;
const shortTx = (u: string) => (u ? `${u.slice(SCAN.length, SCAN.length + 8)}...` : "");

/** PDF (A4). Standard fonts have no naira sign, so amounts say "NGN". */
export function reportPdf(r: Report): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: "A4", margin: 48, info: { Title: `TaxPot ${r.year} tax savings record`, Author: "TaxPot" } });
    const chunks: Buffer[] = [];
    doc.on("data", (c: Buffer) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    const green = "#0b7a4b";
    const muted = "#5b6b63";
    const W = doc.page.width - 96;

    doc.fillColor(green).fontSize(20).font("Helvetica-Bold").text(`TaxPot: ${r.year} tax savings record`);
    doc.moveDown(0.3).fillColor("#a32020").fontSize(10).font("Helvetica-Bold").text(LABEL);
    doc.fillColor(muted).font("Helvetica").fontSize(9).text(`Wallet ${r.owner} · generated ${r.generatedAt.slice(0, 16).replace("T", " ")} UTC · every amount below links to its Celo transaction.`);

    const row = (cols: string[], widths: number[], opts: { bold?: boolean; links?: (string | undefined)[] } = {}) => {
      const y = doc.y;
      let x = 48;
      let h = 0;
      doc.font(opts.bold ? "Helvetica-Bold" : "Helvetica").fontSize(8.5).fillColor("#14211b");
      cols.forEach((c, i) => {
        const link = opts.links?.[i];
        doc.fillColor(link ? green : "#14211b").text(c, x, y, { width: widths[i] - 6, link: link || undefined, underline: !!link });
        h = Math.max(h, doc.y - y);
        x += widths[i];
      });
      doc.y = y + h + 3;
      doc.x = 48;
      if (doc.y > doc.page.height - 70) doc.addPage();
    };

    for (const p of r.pots) {
      const rec = p.records;
      const plan = rec.plan;
      doc.moveDown(1).fillColor("#14211b").font("Helvetica-Bold").fontSize(14).text(rec.pot.label, 48);
      doc.font("Helvetica").fontSize(9.5).fillColor("#14211b");
      doc.text(`Projected income ${ngn(plan.grossNgn)} - deductions ${ngn(plan.deductionsNgn)} = chargeable ${ngn(plan.chargeableNgn)}. Estimated ${r.year} tax ${ngn(plan.annualTaxNgn)}, so ${rec.ratePct.toFixed(2)}% of each payment is set aside.`, { width: W });
      for (const l of plan.lines) doc.fillColor(muted).text(`  ${l.label}: entered ${ngn(l.enteredNgn)}, claimed ${ngn(l.claimedNgn)}`, { width: W });
      doc.fillColor("#14211b").text(`Received ${usdt(rec.year.receivedUsd)} · tax saved ${rec.year.savedNgn.toLocaleString("en-NG")} cNGN (1 cNGN = NGN 1) · deposit ${rec.pot.depositAddress}`, { width: W });

      doc.moveDown(0.6).font("Helvetica-Bold").fontSize(11).text("Payments", 48);
      const pw = [62, 118, 74, 70, 70, 40, 65];
      row(["Date", "Client / job", "Received", "Tax set aside", "To you", "Share", "Proof"], pw, { bold: true });
      if (!p.payments.length) row(["No payments this year"], [W]);
      for (const x of p.payments) {
        row(
          [x.date, x.client ? `${x.client}: ${x.job}` : "Direct to pot", usdt(x.receivedUsd), usdt(x.taxUsd), usdt(x.forwardedUsd), `${x.sharePct.toFixed(2)}%`, shortTx(x.sweepProof)],
          pw,
          { links: [undefined, undefined, x.sweepProof, undefined, x.forwardProof, undefined, x.sweepProof] },
        );
      }

      doc.moveDown(0.6).font("Helvetica-Bold").fontSize(11).text("Tax converted to naira (cNGN, via Textile FX)", 48);
      const cw = [62, 90, 100, 90, 78, 79];
      row(["Date", "USDT sold", "cNGN to tax pot", "Rate", "Swap", "To tax pot"], cw, { bold: true });
      if (!p.conversions.length) row(["No conversions this year (tax shares under $1.20 wait to be converted together)"], [W]);
      for (const c of p.conversions) {
        row([c.date, usdt(c.soldUsd), `${c.cngn.toLocaleString("en-US", { maximumFractionDigits: 2 })} cNGN`, c.ngnPerUsd ? `NGN ${c.ngnPerUsd.toFixed(2)}/$` : "", shortTx(c.swapProof), shortTx(c.payProof)], cw, {
          links: [undefined, undefined, undefined, undefined, c.swapProof, c.payProof],
        });
      }
    }
    doc.moveDown(1.2).font("Helvetica").fontSize(8).fillColor(muted).text(
      "Estimates under the Nigeria Tax Act 2025 (2026 bands, s.30 deductions as entered by the user). TaxPot does not verify deduction documents or file returns. Keep receipts for every deduction and confirm your position with a tax professional.",
      48,
      undefined,
      { width: W },
    );
    doc.end();
  });
}
