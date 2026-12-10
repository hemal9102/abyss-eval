#!/usr/bin/env node
/**
 * ABYSS unit economics. Run: npm run finmodel
 * All numbers are a model, not a promise. Edit the INPUT block.
 */

const INPUT = {
  arpuUsd: 17,
  cogsShare: 0.1, // 10% ceiling at ×10 markup
  referralShare: 0.05, // flat 5% revenue share on every payment
  paymentFee: 0.045,
  tax: 0.06,
  support: 0.02,
  churnMonth: 0.08,
  paidShare: 0.35,
  cacUsd: 8,
  annualDiscount: 0.05,
};

const cm = 1 - INPUT.cogsShare - INPUT.referralShare - INPUT.paymentFee - INPUT.tax - INPUT.support;
const contributionPerUser = INPUT.arpuUsd * cm;
const ltv = contributionPerUser / INPUT.churnMonth;
const blendedCac = INPUT.cacUsd * INPUT.paidShare;
const paybackMonths = blendedCac / contributionPerUser;

const milestones = [
  { month: 1, subs: 80 },
  { month: 2, subs: 180 },
  { month: 3, subs: 350 },
  { month: 6, subs: 2000 },
  { month: 9, subs: 7500 },
  { month: 12, subs: 23000 },
  { month: 15, subs: 38000 },
  { month: 18, subs: 55000 },
];

function pnl(subs) {
  const revenue = subs * INPUT.arpuUsd;
  const cogs = revenue * INPUT.cogsShare;
  const partners = revenue * INPUT.referralShare;
  const fees = revenue * INPUT.paymentFee;
  const tax = revenue * INPUT.tax;
  const support = revenue * INPUT.support;
  const contribution = revenue - cogs - partners - fees - tax - support;
  return { revenue, cogs, partners, fees, tax, support, contribution };
}

const fmt = (n) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", maximumFractionDigits: 0 }).format(n);

console.log("ABYSS · unit economics (model)");
console.log("────────────────────────────────────────");
console.log("ARPU:", fmt(INPUT.arpuUsd), "| COGS:", INPUT.cogsShare * 100 + "%", "| partners:", INPUT.referralShare * 100 + "%");
console.log("Contribution before CAC:", fmt(contributionPerUser), "| CM:", (cm * 100).toFixed(1) + "%");
console.log("LTV at churn", INPUT.churnMonth * 100 + "%:", fmt(ltv));
console.log("Blended CAC (35% paid):", fmt(blendedCac), "| payback:", paybackMonths.toFixed(2), "mo | LTV/CAC:", (ltv / blendedCac).toFixed(1) + "x");
console.log("");

console.log("P&L checkpoints");
console.log("────────────────────────────────────────");
const table = milestones.map((m) => {
  const p = pnl(m.subs);
  return {
    Month: m.month,
    Subs: m.subs,
    MRR: fmt(p.revenue),
    COGS: fmt(p.cogs),
    Partners: fmt(p.partners),
    Tax: fmt(p.tax),
    Contribution: fmt(p.contribution),
    "Contribution %": ((p.contribution / p.revenue) * 100).toFixed(1) + "%",
  };
});
console.table(table);

const last = milestones[milestones.length - 1];
console.log("ARR at M18:", fmt(last.subs * INPUT.arpuUsd * 12), "| 4×ARR valuation:", fmt(last.subs * INPUT.arpuUsd * 12 * 4));
console.log("");

console.log("Subscribers needed for $1B ARR");
console.log("────────────────────────────────────────");
for (const arpu of [9, 17, 79]) {
  console.log("ARPU", fmt(arpu), "→", new Intl.NumberFormat("en-US").format(Math.ceil(1_000_000_000 / (arpu * 12))), "subscriptions");
}
console.log("");

console.log("90-day test budget (not a guarantee)");
console.log("────────────────────────────────────────");
const budget = [
  ["UGC / creators (30–50 integrations)", 2000],
  ["Paid social tests", 1700],
  ["Partner contest and bonuses", 1000],
  ["Landing, design, legal", 900],
  ["Error reserve", 600],
];
for (const [name, amount] of budget) console.log("-", name, ":", fmt(amount));
console.log("Total:", fmt(budget.reduce((sum, [, n]) => sum + n, 0)));
console.log("");
console.log("Rule: if actual CAC > $14 or payback > 2 months — cut the channel, do not hope.");
console.log("The flat 5% partner cut is a predictable acquisition cost. Track blended CAC, not ads alone.");
