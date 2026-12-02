/**
 * Ask TaxPot (M8, part 1): plain-language answers from a pot's own records and the 2026 rules.
 * No AI and no cost: every number comes from the records, the plan and the tax module, so an answer
 * is always consistent with what the records page and the report show. Estimates, not tax advice.
 */
import { annualTax } from "./tax/nigeria2026.js";
import { DEDUCTION_FIELDS, estimate, RENT_RELIEF_CAP_NGN, type Deductions } from "./tax/deductions.js";
import type { PotRecords } from "./web/records.js";
import { usd } from "./web/records.js";

export type Intent = "saved" | "why_taken" | "year_end" | "deductions" | "rate" | "unknown";

export interface Answer {
  intent: Intent;
  /** Short paragraphs of plain text (the page escapes them). */
  paragraphs: string[];
  /** Links to proof or to where the user can act. */
  links: { label: string; href: string }[];
}

export const SUGGESTED = [
  "How much tax have I saved this year?",
  "Why was tax taken from my last payment?",
  "How much would I owe if the year ended today?",
  "Can I claim my rent?",
];

const naira = (n: number) => `₦${Math.round(n).toLocaleString("en-NG")}`;
const dollars = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (n: number) => `${n.toFixed(1)}%`;

export function classify(q: string): Intent {
  const s = q.toLowerCase();
  if (/\b(rent|claim|deduct|deduction|relief|pension|nhis|nhf|health insurance|housing fund|life insurance|annuity|mortgage|home loan|expense|laptop|data|software)\b/.test(s)) return "deductions";
  if (/(year end|year ended|end of the year|if the year|owe|tax bill|bill)/.test(s)) return "year_end";
  if (/\b(why|taken|took|deducted from|cut|last payment|that payment)\b/.test(s)) return "why_taken";
  if (/\b(saved|save|saving|on track|behind|ahead|so far|how much tax)\b/.test(s)) return "saved";
  if (/\b(rate|percent|percentage|%|how much do you take|how is)\b/.test(s)) return "rate";
  return "unknown";
}

/** First naira amount in a question: "1.2m", "₦800k", "1,500,000", "500 thousand". */
export function parseNaira(q: string): number | null {
  const m = q.toLowerCase().replace(/,/g, "").match(/(?:₦|ngn|n)?\s*(\d+(?:\.\d+)?)\s*(m|million|k|thousand)?\b/);
  if (!m) return null;
  let n = Number(m[1]);
  if (m[2] === "m" || m[2] === "million") n *= 1_000_000;
  if (m[2] === "k" || m[2] === "thousand") n *= 1_000;
  return Number.isFinite(n) && n >= 1000 ? Math.round(n) : null;
}

function planWorking(r: PotRecords): string {
  const p = r.plan;
  return `Your plan: ${naira(p.grossNgn)} projected income${r.plan.personal ? " (across your Self-verified agents)" : ""} − ${naira(p.deductionsNgn)} deductions = ${naira(p.chargeableNgn)} chargeable income. Tax on that under the 2026 bands is ${naira(p.annualTaxNgn)}, which is ${pct(r.ratePct)} of your income, so TaxPot sets aside ${pct(r.ratePct)} of each payment.`;
}

const recordsLink = (r: PotRecords) => ({ label: "See your records", href: `/pot/${r.pot.id}` });
const editLink = (r: PotRecords) => ({ label: "Update income and deductions", href: `/dashboard#${r.pot.id}` });

export function answer(r: PotRecords, question: string): Answer {
  const intent = classify(question);
  const y = r.year;
  const rate = r.ngnPerUsd;
  switch (intent) {
    case "saved": {
      const t = r.track;
      const status =
        t.state === "behind"
          ? `You're behind by ${t.gapNgn !== null ? naira(t.gapNgn) : dollars(t.gapUsd)}, because your plan changed after some payments came in. TaxPot will save a little more from your next payments, at most half again of the usual share, until you're level.`
          : t.state === "ahead"
            ? `You're ahead by ${t.gapNgn !== null ? naira(-t.gapNgn) : dollars(-t.gapUsd)}. TaxPot will save less from your next payments until you're level.`
            : t.state === "no_payments"
              ? "No payments have arrived yet."
              : t.state === "no_tax"
                ? "At this income, after deductions, no tax is due, so nothing is held back."
                : "You're on track: every payment so far has its tax set aside.";
      return {
        intent,
        paragraphs: [
          `So far you've been paid ${dollars(y.receivedUsd)} through TaxPot in ${r.payments.filter((p) => p.status === "done").length} payment(s). TaxPot has saved ${naira(y.savedNgn)} in cNGN${y.pendingUsd > 0 ? `, including ${dollars(y.pendingUsd)} of tax waiting to be converted` : ""}.`,
          y.projectedTaxNgn > 0
            ? `Your estimated tax for 2026 is ${naira(y.projectedTaxNgn)}, so you've saved ${Math.round(y.progress * 100)}% of it.`
            : "Your estimated tax for 2026 is ₦0.",
          status,
        ],
        links: [recordsLink(r)],
      };
    }
    case "why_taken": {
      const last = r.payments.find((p) => p.status === "done");
      if (!last) return { intent, paragraphs: ["No payment has been split yet, so nothing has been taken.", planWorking(r)], links: [recordsLink(r)] };
      const got = usd(last.sweptUsdt);
      const tax = usd(last.taxUsdt);
      const share = got > 0 ? (tax / got) * 100 : 0;
      const differs = Math.abs(share - r.ratePct) > 0.1;
      return {
        intent,
        paragraphs: [
          `Your last payment, on ${last.createdAt.slice(0, 10)}, was ${dollars(got)}. TaxPot set aside ${dollars(tax)}${rate ? ` (about ${naira(tax * rate)})` : ""}, which is ${pct(share)}, and sent ${dollars(usd(last.forwardUsdt))} to your main wallet.`,
          planWorking(r),
          differs
            ? `That payment's share was different from your current rate because of catch-up: your plan changed (income, deductions or another agent), and TaxPot adjusts the next payments so total savings match the plan. It never takes more than half again of the usual share, and never refunds.`
            : "Nothing is taken as a fee: the set-aside amount becomes cNGN in your own tax-pot wallet. Small amounts are held until they reach $1.20, then converted together.",
        ],
        links: [recordsLink(r), ...(last.sweepTx?.startsWith("0x") ? [{ label: "Proof on Celoscan", href: `https://celoscan.io/tx/${last.sweepTx}` }] : [])],
      };
    }
    case "year_end": {
      if (y.receivedNgn === null) {
        return {
          intent,
          paragraphs: [
            `You've been paid ${dollars(y.receivedUsd)} so far, but there's no naira rate on record yet to value it. Once your first tax share is converted, TaxPot can work this out in naira.`,
            planWorking(r),
          ],
          links: [recordsLink(r)],
        };
      }
      const chargeable = Math.max(0, y.receivedNgn - r.plan.deductionsNgn);
      const owe = annualTax(chargeable);
      const diff = y.savedNgn - owe;
      return {
        intent,
        paragraphs: [
          `You've been paid about ${naira(y.receivedNgn)} through TaxPot so far (at ${naira(rate!)} per dollar). If 2026 ended today, after your ${naira(r.plan.deductionsNgn)} of deductions, chargeable income would be ${naira(chargeable)} and tax about ${naira(owe)}.`,
          `You've saved ${naira(y.savedNgn)}, so you'd be ${diff >= 0 ? `${naira(diff)} ahead` : `${naira(-diff)} short`}.${owe === 0 ? " The first ₦800,000 of chargeable income is tax-free, so early in the year you'll usually be ahead." : ""}`,
          "This only counts income paid through TaxPot. Add any other income before relying on it.",
        ],
        links: [recordsLink(r)],
      };
    }
    case "deductions": {
      const s = question.toLowerCase();
      const field = DEDUCTION_FIELDS.find((f) =>
        f.key === "rentPaidNgn" ? /\brent\b/.test(s)
        : f.key === "pensionNgn" ? /pension/.test(s)
        : f.key === "nhisNgn" ? /nhis|health insurance/.test(s)
        : f.key === "nhfNgn" ? /nhf|housing fund/.test(s)
        : f.key === "lifeInsuranceNgn" ? /life insurance|annuity/.test(s)
        : f.key === "homeLoanInterestNgn" ? /mortgage|home loan|housing loan/.test(s)
        : /expense|laptop|data|software|tools?\b/.test(s),
      );
      const rules: Record<keyof Deductions, string> = {
        rentPaidNgn: `Yes. Under the Nigeria Tax Act 2025 (s.30) you can deduct 20% of the rent you pay in the year, up to ${naira(RENT_RELIEF_CAP_NGN)}. It applies to rent for where you live, and you need the tenancy agreement or receipts.`,
        pensionNgn: "Yes. Contributions under the Pension Reform Act are deductible, including voluntary contributions to a pension account if you're self-employed.",
        nhisNgn: "Yes. National Health Insurance contributions are deductible.",
        nhfNgn: "Yes. National Housing Fund contributions are deductible.",
        lifeInsuranceNgn: "Yes. Premiums on life insurance or a deferred annuity for yourself (or your spouse) are deductible.",
        homeLoanInterestNgn: "Yes. Interest on a loan to build or buy a home you live in is deductible.",
        workExpensesNgn: "Yes, for income that isn't a salary: costs wholly and exclusively incurred in earning it, such as data, a work laptop, software and tools. Personal spending doesn't count.",
      };
      const paragraphs: string[] = [];
      if (field) paragraphs.push(rules[field.key]);
      else paragraphs.push(`The Nigeria Tax Act 2025 lets you deduct rent relief (20% of rent, up to ${naira(RENT_RELIEF_CAP_NGN)}), pension, NHIS, NHF, life insurance or annuity premiums, interest on a home loan, and, for non-salary income, work expenses. Keep documents for each one.`);
      const current = r.plan.lines.length ? r.plan.lines.map((l) => `${l.label} ${naira(l.claimedNgn)}`).join(", ") : "none";
      paragraphs.push(`You currently claim: ${current}. ${planWorking(r)}`);
      const amount = parseNaira(question);
      if (field && amount) {
        const entered: Deductions = Object.fromEntries(r.plan.lines.map((l) => [l.key, l.enteredNgn]));
        entered[field.key] = amount;
        const next = estimate(r.plan.grossNgn, entered);
        paragraphs.push(
          `With ${field.label.toLowerCase()} of ${naira(amount)}, your chargeable income would be ${naira(next.chargeableNgn)}, tax about ${naira(next.annualTaxNgn)} (instead of ${naira(r.plan.annualTaxNgn)}), and TaxPot would set aside ${pct(next.rateOnGross * 100)} of each payment instead of ${pct(r.ratePct)}.`,
        );
      }
      return { intent, paragraphs, links: [editLink(r), { label: "Try it in the calculator", href: "/calculator" }] };
    }
    case "rate":
      return { intent, paragraphs: [planWorking(r), "Change your income or deductions and the rate updates at once; catch-up evens out earlier payments."], links: [editLink(r)] };
    default:
      return {
        intent,
        paragraphs: ["I can answer questions about this pot's savings, payments and deductions. Try one of these:"],
        links: SUGGESTED.map((q) => ({ label: q, href: `/pot/${r.pot.id}/ask?q=${encodeURIComponent(q)}` })),
      };
  }
}
