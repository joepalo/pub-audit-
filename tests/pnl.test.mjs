import { test } from "node:test";
import assert from "node:assert/strict";
import { RATES, TEMPLATES, NLW_2027, nlw2027Impact, examplePlan, blankPlan, upgrade, annual, seasonFactors, loanSchedule, staffCost, pnl, breakEven, sensitivity, months, cashMonths, cashWeeks, moneyNeeded, incomeTax, class4, employeeNi, corporationTax, personalAllowance, takeHome } from "../js/pnl.js";

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);
const simple = () => {
  // A plan shaped like the original workbook: three sales lines, no loan.
  const p = blankPlan();
  p.sales = [{ id: "d", label: "Drinks", weekly: 7710, gp: 100 - 43.33, vat: 20, costVat: 20 }, { id: "f", label: "Food", weekly: 250, gp: 100 - 41.54, vat: 20, costVat: 0 }, { id: "o", label: "Other", weekly: 100, gp: 100, vat: 0, costVat: 0 }];
  return p;
};

test("annualises weekly, monthly and yearly amounts", () => {
  assert.equal(annual(100, "week"), 5200);
  assert.equal(annual(100, "month"), 1200);
  assert.equal(annual(100, "year"), 100);
  assert.equal(annual("", "week"), 0);
});

test("sales and gross profit match the original workbook", () => {
  const r = pnl(simple());
  assert.equal(r.salesTotal, 419120);
  near(r.gross, 240001, 1);
});

test("every template gives a positive, sensible plan", () => {
  for (const t of Object.keys(TEMPLATES)) {
    const r = pnl(examplePlan(t));
    assert.ok(r.salesTotal > 100000, t);
    assert.ok(r.profit > 0, `${t} profit ${r.profit}`);
  }
});

test("staff costs by role: pay, holiday, NI per person, allowance, pension", () => {
  const s = staffCost({ lines: [{ hours: 170, rate: 13.1, people: 7 }], holiday: true, pension: true, ea: true });
  near(s.pay, 115804); near(s.holiday, 13977.54); near(s.ni, 14217.23);
  assert.equal(s.allowance, 10500); near(s.pension, 2583.05); near(s.total, 136081.82);
  // Two roles: NI is worked out per role, not on the average
  const two = staffCost({ lines: [{ hours: 100, rate: 12.71, people: 5 }, { hours: 40, rate: 16, people: 1 }], holiday: false, pension: false, ea: false });
  near(two.ni, 5 * Math.max(0, (100 * 12.71 * 52) / 5 - 5000) * 0.15 + (40 * 16 * 52 - 5000) * 0.15);
});

test("seasonal pattern moves sales between months but keeps the year's total", () => {
  const f = seasonFactors([82, 85, 95, 100, 105, 105, 108, 108, 95, 100, 100, 117]);
  near(f.reduce((t, x) => t + x, 0), 12, 1e-9);
  const p = examplePlan(); p.cash.rampWeeks = 0;
  near(months(p).sales, pnl(p).salesTotal, 0.01);
});

test("loan: equal monthly payments, interest in the P&L, capital in the cash", () => {
  const l = loanSchedule({ loan: 50000, rate: 8, years: 5 });
  near(l.payment, 1013.82);
  near(l.interest + l.capital, 1013.82 * 12, 0.05);
  near(l.left, 50000 - l.capital, 0.001);
  const p = examplePlan(); const before = pnl(p).profit;
  p.funding.loan = 50000;
  near(pnl(p).profit, before - l.interest, 0.01);
  assert.equal(loanSchedule({ loan: 12000, rate: 0, years: 1 }).payment, 1000);
});

test("break-even sales give zero profit, for every deal type", () => {
  for (const type of ["fixed", "turnover", "share"]) {
    const p = examplePlan(); p.deal.type = type; p.deal.base = 20000; p.deal.fee = 500;
    const be = breakEven(p);
    const weekly = p.sales.reduce((t, l) => t + Number(l.weekly), 0);
    near(pnl(p, { salesFactor: be / weekly }).profit, 0, 1);
  }
});

test("rent as a % of sales has a minimum", () => {
  const p = examplePlan(); p.deal = { ...p.deal, type: "turnover", pct: 10, base: 0 };
  const r = pnl(p); near(r.rent, r.salesTotal * 0.1);
  p.deal.base = 60000; assert.equal(pnl(p).rent, 60000);
});

test("share of takings: income is your share, company-paid costs drop out", () => {
  const p = examplePlan(); p.deal = { ...p.deal, type: "share", share: 25, stockBy: "company", staffBy: "you", fee: 0 };
  p.costs.find((c) => c.id === "energy").payer = "company";
  const r = pnl(p);
  near(r.income, r.salesTotal * 0.25);
  assert.equal(r.cogs, 0); assert.equal(r.card, 0);
  assert.equal(r.costs.find((c) => c.id === "energy").value, 0);
  p.deal.stockBy = "you"; assert.ok(pnl(p).cogs > 0);
});

test("VAT: paid to HMRC quarterly, 1 month and 7 days after each quarter", () => {
  const p = examplePlan();
  const c = cashMonths(p), m = months(p);
  const paid = c.rows.map((r) => r.vatPaid);
  assert.deepEqual(paid.map((x) => x > 0), [false, false, false, false, true, false, false, true, false, false, true, false]);
  near(paid[4], m.rows.slice(0, 3).reduce((t, r) => t + r.vatNet, 0));
  near(c.vatOwed, m.rows.slice(9).reduce((t, r) => t + r.vatNet, 0));
  p.vatRegistered = false;
  assert.equal(months(p).vatNet, 0);
});

test("monthly cash adds up", () => {
  const p = examplePlan();
  const c = cashMonths(p);
  near(c.closing, c.opening + c.rows.reduce((t, r) => t + r.net, 0), 0.001);
  near(c.opening, 40000 - 18000);
  // Quarterly rent in advance: months 1, 4, 7, 10
  assert.deepEqual(c.rows.map((r) => r.rent > 0), [true, false, false, true, false, false, true, false, false, true, false, false]);
});

test("weekly cash: opening stock in week 1, quarterly rent, supplier credit", () => {
  const p = examplePlan();
  const c = cashWeeks(p);
  near(c.rows[0].rent, 7500); assert.equal(c.rows[1].rent, 0);
  near(c.rows[0].supplier, 5000); // stock paid; the first week's order is on credit
  near(c.closing, c.opening + c.rows.reduce((t, r) => t + r.net, 0), 0.001);
  assert.ok(c.owed > 0);
  // vatHeld subtracts input VAT on VATable running costs and rent, not just COGS.
  const noRentVat = examplePlan();
  noRentVat.deal.rentVat = false;
  assert.ok(cashWeeks(noRentVat).vatHeld > c.vatHeld);
});

test("money needed is independent of starting funding and sets buffer + shortfall", () => {
  const base = examplePlan("wet");
  const mFull = moneyNeeded(base);
  const pMid = examplePlan("wet"); pMid.funding.own = 15000;
  const mMid = moneyNeeded(pMid);
  const pZero = examplePlan("wet"); pZero.funding.own = 0;
  const mZero = moneyNeeded(pZero);
  near(mFull.total, mMid.total, 0.01);
  near(mFull.total, mZero.total, 0.01);
  near(mFull.buffer, mZero.buffer, 0.01);
  assert.equal(mFull.short, 0);
  near(mMid.short, mMid.total - mMid.have, 0.01);
  near(mZero.short, mZero.total, 0.01);
});

test("sensitivity grid: middle cell is the plan", () => {
  const p = examplePlan();
  near(sensitivity(p)[2].cells[2].profit, pnl(p).profit, 0.001);
});

test("income tax 2026/27 bands, including the allowance taper", () => {
  near(incomeTax({ earnings: 40000 }).total, 5486);
  near(incomeTax({ earnings: 60000 }).total, 11432);
  assert.equal(personalAllowance(110000), 7570);
  near(incomeTax({ earnings: 110000 }).total, 33432);
});

test("dividends: allowance uses the band, 10.75% from April 2026", () => {
  near(incomeTax({ earnings: 12570, dividends: 30000 }).dividendTax, 3171.25);
  const old = { ...RATES, dividendRates: [0.0875, 0.3375, 0.3935] };
  near(incomeTax({ earnings: 12750, dividends: 9700.285 }, old).dividendTax, 805.02); // the workbook's figure
});

test("National Insurance and Corporation Tax", () => {
  near(class4(40000), 1645.8); near(class4(60000), 2456.6);
  near(employeeNi(12750), 14.4); assert.equal(employeeNi(12570), 0);
  near(corporationTax(40000), 7600); near(corporationTax(100000), 22750); near(corporationTax(300000), 75000);
});

test("Ltd take-home matches the workbook's company figures", () => {
  const p = examplePlan(); p.staff.ea = false;
  p.owners = { structure: "ltd", count: 2, salary: 12750, buffer: 10000, associated: 1 };
  const t = takeHome(p, 64122);
  near(t.dirNi, 2325); near(t.ct, 6896.43); near(t.dividends, 9700.285, 0.001);
});

test("sole trader split between partners", () => {
  const p = examplePlan(); p.owners = { structure: "sole", count: 2 };
  const t = takeHome(p, 80000);
  assert.equal(t.share, 40000); near(t.each, 40000 - 5486 - 1645.8);
});

test("old saved plans are upgraded", () => {
  const old = { name: "Mine", weeks: 52, sales: { drinks: 6000, food: 1000, other: 0 }, gp: { drinks: 58, food: 65 }, staff: { hours: 100, rate: 13, people: 5, holiday: true, pension: false, ea: true }, costs: [{ id: "x", group: "running", label: "X", amount: 10, per: "week" }], card: 1.5, rent: { amount: 20000, per: "year", pay: "month" }, cash: { opening: 10000, oneOff: 2000, stock: 3000, stockWeeks: 1, credit: 1, rampStart: 90, rampWeeks: 4 }, owners: { structure: "sole", count: 1 } };
  const p = upgrade(old);
  assert.equal(p.v, 2); assert.equal(p.sales[0].weekly, 6000); assert.equal(p.deal.rent, 20000); assert.equal(p.deal.rentPay, "month");
  assert.equal(p.staff.lines[0].hours, 100); assert.equal(p.funding.own, 12000); assert.equal(p.startup[0].amount, 2000);
  assert.ok(Number.isFinite(pnl(p).profit));
});

test("April 2027 NLW stress test lifts rates under £13.21 cleanly without mutating original plan", () => {
  const p = examplePlan("wet");
  const beforeRate = p.staff.lines[0].rate;
  assert.ok(beforeRate < NLW_2027.adult21);
  const imp = nlw2027Impact(p);
  assert.equal(p.staff.lines[0].rate, beforeRate, "original plan unchanged");
  assert.equal(imp.affectedLines, 1);
  assert.ok(imp.annualStaffDelta > 2400, "extra wage + on-costs reflected");
  assert.ok(imp.projectedProfit < imp.currentProfit);
  assert.equal(imp.liftedPlan.staff.lines[1].rate, 14, "lines >= £13.21 preserved");
});
