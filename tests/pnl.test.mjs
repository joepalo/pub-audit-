import { test } from "node:test";
import assert from "node:assert/strict";
import { RATES, examplePlan, blankPlan, annual, staffCost, pnl, sensitivity, cashflow, incomeTax, class4, employeeNi, corporationTax, personalAllowance, takeHome } from "../js/pnl.js";

const near = (a, b, tol = 0.01) => assert.ok(Math.abs(a - b) <= tol, `${a} ≠ ${b}`);

test("annualises weekly, monthly and yearly amounts", () => {
  assert.equal(annual(100, "week"), 5200);
  assert.equal(annual(100, "month"), 1200);
  assert.equal(annual(100, "year"), 100);
  assert.equal(annual("", "week"), 0);
});

test("sales and gross profit match the original workbook", () => {
  // Same inputs as the planning workbook this tool is based on.
  const p = blankPlan();
  p.sales = { drinks: 7710, food: 250, other: 100 };
  p.gp = { drinks: 100 - 43.33, food: 100 - 41.54 };
  const r = pnl(p);
  assert.equal(r.sales.total, 419120);
  near(r.gross, 240001, 1);
});

test("staff costs: pay, holiday, employer NI less Employment Allowance, pension", () => {
  const s = staffCost({ hours: 170, rate: 13.1, people: 7, holiday: true, pension: true, ea: true });
  near(s.pay, 115804);
  near(s.holiday, 13977.54);
  near(s.ni, 14217.23);
  assert.equal(s.allowance, 10500);
  near(s.pension, 2583.05);
  near(s.total, 136081.82);
  const noEa = staffCost({ hours: 170, rate: 13.1, people: 7, holiday: true, pension: true, ea: false });
  near(noEa.total - s.total, 10500);
  // Part-timers under the pension trigger: no employer pension
  assert.equal(staffCost({ hours: 40, rate: 12.71, people: 4, holiday: true, pension: true }).pension, 0);
});

test("profit adds up and break-even sales give zero profit", () => {
  const p = examplePlan();
  const r = pnl(p);
  const costs = r.costs.reduce((t, c) => t + c.value, 0);
  near(r.profit, r.sales.total - r.cogs.total - r.staff.total - costs - r.card - r.rent, 0.001);
  const at = pnl(p, { salesFactor: r.breakEven / (r.sales.total / r.weeks) });
  near(at.profit, 0, 0.5);
});

test("sensitivity grid: middle cell is the plan", () => {
  const p = examplePlan();
  const g = sensitivity(p);
  near(g[2].cells[2].profit, pnl(p).profit, 0.001);
  assert.ok(g[4].cells[2].profit > g[0].cells[2].profit);
});

test("cashflow: opening costs in week 1, quarterly rent in advance, supplier credit", () => {
  const p = examplePlan();
  const c = cashflow(p);
  assert.equal(c.rows.length, 12);
  near(c.rows[0].rent, 7500);
  assert.equal(c.rows[1].rent, 0);
  near(c.rows[0].oneOff, 11000);
  assert.equal(c.rows[0].supplier, 0); // one week's credit: nothing paid in week 1
  near(c.closing, c.opening + c.rows.reduce((t, r) => t + r.net, 0), 0.001);
  assert.ok(c.owed > 0);
  const cash = { ...p.cash, credit: 0 };
  assert.equal(cashflow({ ...p, cash }).owed, 0);
});

test("income tax 2026/27 bands, including the allowance taper", () => {
  near(incomeTax({ earnings: 40000 }).total, 5486);
  near(incomeTax({ earnings: 60000 }).total, 11432);
  assert.equal(personalAllowance(110000), 7570);
  near(incomeTax({ earnings: 110000 }).total, 33432);
});

test("dividends: allowance uses the band, 10.75% basic rate from April 2026", () => {
  near(incomeTax({ earnings: 12570, dividends: 30000 }).dividendTax, 3171.25);
  // The original workbook's case, with last year's 8.75% rate, gives its £805.02
  const old = { ...RATES, dividendRates: [0.0875, 0.3375, 0.3935] };
  near(incomeTax({ earnings: 12750, dividends: 9700.285 }, old).dividendTax, 805.02);
});

test("National Insurance: Class 4 and employee Class 1", () => {
  near(class4(40000), 1645.8);
  near(class4(60000), 2456.6);
  near(employeeNi(12750), 14.4);
  assert.equal(employeeNi(12570), 0);
});

test("Corporation Tax with marginal relief", () => {
  near(corporationTax(40000), 7600);
  near(corporationTax(100000), 22750);
  near(corporationTax(300000), 75000);
  near(corporationTax(40000, 2), 40000 * 0.25 - (125000 - 40000) * 0.015); // two associated companies
});

test("Ltd take-home matches the workbook's company figures", () => {
  const p = examplePlan();
  p.staff.ea = false;
  p.owners = { structure: "ltd", count: 2, salary: 12750, buffer: 10000, associated: 1 };
  const t = takeHome(p, 64122);
  near(t.dirNi, 2325);
  near(t.ct, 6896.43);
  near(t.dividends, 9700.285, 0.001);
});

test("Employment Allowance left over covers directors' NI", () => {
  const p = examplePlan();
  p.staff = { hours: 20, rate: 12.71, people: 1, holiday: true, pension: false, ea: true };
  p.owners = { structure: "ltd", count: 2, salary: 12750, buffer: 0, associated: 1 };
  assert.equal(takeHome(p, 50000).dirNi, 0);
});

test("sole trader split between partners", () => {
  const p = examplePlan();
  p.owners = { structure: "sole", count: 2 };
  const t = takeHome(p, 80000);
  assert.equal(t.share, 40000);
  near(t.each, 40000 - 5486 - 1645.8);
});
