// P&L planner: the maths. Pure functions, no screen code, so they can be tested.
// Everything is ex VAT. Rates are for the 2026/27 tax year (England, Wales and
// Northern Ireland income tax bands) and need checking every April.

export const RATES = {
  year: "2026/27",
  checked: "30 November 2026",
  holidayAccrual: 0.1207, // 5.6 weeks' holiday / 46.4 working weeks
  erNiRate: 0.15, erNiThreshold: 5000, employmentAllowance: 10500,
  pensionRate: 0.03, pensionTrigger: 10000, pensionLower: 6240, pensionUpper: 50270,
  eeNiRate: 0.08, eeNiUpperRate: 0.02, niPrimary: 12570, niUpper: 50270,
  class4Rate: 0.06, class4UpperRate: 0.02,
  personalAllowance: 12570, paTaperFrom: 100000, basicBand: 37700, additionalFrom: 125140,
  incomeRates: [0.2, 0.4, 0.45],
  dividendAllowance: 500, dividendRates: [0.1075, 0.3575, 0.3935],
  ctSmallRate: 0.19, ctMainRate: 0.25, ctLower: 50000, ctUpper: 250000, ctReliefFraction: 3 / 200,
};

export const SOURCES = [
  ["National Living Wage", "https://www.gov.uk/national-minimum-wage-rates"],
  ["Employer National Insurance and Employment Allowance", "https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027"],
  ["Workplace pensions", "https://www.gov.uk/workplace-pensions-employers"],
  ["Income Tax rates", "https://www.gov.uk/income-tax-rates"],
  ["Tax on dividends", "https://www.gov.uk/tax-on-dividends"],
  ["Self-employed National Insurance", "https://www.gov.uk/self-employed-national-insurance-rates"],
  ["Corporation Tax and marginal relief", "https://www.gov.uk/guidance/corporation-tax-marginal-relief"],
  ["Business rates", "https://www.gov.uk/calculate-your-business-rates"],
];

export const PERIODS = { week: "a week", month: "a month", year: "a year" };

// The running costs a pub usually has. Amounts are for the example pub only.
export const COST_GROUPS = [
  ["premises", "The building"],
  ["licences", "Licences and subscriptions"],
  ["running", "Running the pub"],
];

export const DEFAULT_COSTS = [
  { id: "energy", group: "premises", label: "Gas, electricity and water", amount: 450, per: "week", help: "Your biggest bill after wages and rent. Ask the outgoing tenant or the landlord for the last 12 months of bills." },
  { id: "rates", group: "premises", label: "Business rates", amount: 3000, per: "year", help: "Rateable value × the multiplier, less any relief. Check the property on GOV.UK and ask the council what you'll actually pay." },
  { id: "repairs", group: "premises", label: "Repairs and maintenance", amount: 100, per: "week", help: "Fridges, glasswashers, the cellar cooler and the odd plumber. Allow more in year one." },
  { id: "insurance", group: "premises", label: "Insurance", amount: 2400, per: "year", help: "Contents, stock, public and employer's liability, and business interruption." },
  { id: "cleaning", group: "premises", label: "Cleaning and waste", amount: 80, per: "week", help: "Bin and glass collections, food waste, cleaning products or contract cleaners." },
  { id: "music", group: "licences", label: "Music licence (PPL PRS)", amount: 1800, per: "year", help: "Needed to play recorded or live music to the public. The cost depends on the size of the pub and how you use music." },
  { id: "premlicence", group: "licences", label: "Premises licence annual fee", amount: 190, per: "year", help: "Set by the property's rateable value band. Your council's licensing team will tell you which band." },
  { id: "tvlicence", group: "licences", label: "TV licence", amount: 180, per: "year", help: "£180 a year from April 2026 if you show live TV or use iPlayer." },
  { id: "paytv", group: "licences", label: "Sports TV (Sky, TNT)", amount: 0, per: "month", help: "Commercial packages are priced by the pub's size. Get a written quote." },
  { id: "phone", group: "licences", label: "Phone and internet", amount: 60, per: "month", help: "" },
  { id: "software", group: "licences", label: "Till, booking and software", amount: 80, per: "month", help: "EPOS, booking system, rota and accounts software." },
  { id: "marketing", group: "running", label: "Marketing and events", amount: 150, per: "week", help: "Quiz prizes, bands, posters, social media ads. Spend more in the first few months." },
  { id: "consumables", group: "running", label: "Bar and kitchen consumables", amount: 50, per: "week", help: "Napkins, straws, blue roll, line cleaner, gas for the cellar." },
  { id: "compliance", group: "running", label: "Compliance and safety", amount: 50, per: "week", help: "Fire alarm and extinguisher servicing, gas safety, pest control, electrical testing." },
  { id: "fees", group: "running", label: "Accountant and stocktaker", amount: 400, per: "month", help: "Bookkeeping, payroll, year-end accounts and stock takes." },
  { id: "other", group: "running", label: "Other and contingency", amount: 40, per: "week", help: "Something always comes up. Keep a little back." },
];

export function examplePlan() {
  return {
    name: "The Fox & Lantern (example)",
    weeks: 52,
    sales: { drinks: 6500, food: 2000, other: 150 },
    gp: { drinks: 58, food: 65 },
    staff: { hours: 170, rate: 13.1, people: 7, holiday: true, pension: true, ea: true },
    costs: DEFAULT_COSTS.map((c) => ({ ...c })),
    card: 1.5,
    rent: { amount: 30000, per: "year", pay: "quarter" },
    loan: { amount: 0, per: "month" },
    cash: { opening: 20000, oneOff: 6000, stock: 5000, stockWeeks: 1.5, credit: 1, rampStart: 80, rampWeeks: 6 },
    owners: { structure: "ltd", count: 2, salary: 12570, buffer: 5000, associated: 1 },
  };
}

export function blankPlan() {
  const p = examplePlan();
  p.name = "";
  p.sales = { drinks: "", food: "", other: "" };
  p.staff = { ...p.staff, hours: "", rate: "", people: "" };
  p.costs = DEFAULT_COSTS.map((c) => ({ ...c, amount: "" }));
  p.rent = { ...p.rent, amount: "" };
  p.cash = { ...p.cash, opening: "", oneOff: "", stock: "" };
  return p;
}

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };
const r2 = (x) => Math.round(x * 100) / 100;

export function annual(amount, per, weeks = 52) {
  const a = n(amount);
  return per === "week" ? a * weeks : per === "month" ? a * 12 : a;
}

// Staff costs from planned hours: pay, holiday pay, employer NI, employer pension.
export function staffCost(s, weeks = 52, R = RATES) {
  const hours = n(s.hours), rate = n(s.rate), people = Math.max(0, Math.round(n(s.people)));
  const pay = hours * rate * weeks;
  const holiday = s.holiday ? pay * R.holidayAccrual : 0;
  const gross = pay + holiday;
  const each = people ? gross / people : 0;
  const ni = people ? people * Math.max(0, each - R.erNiThreshold) * R.erNiRate : 0;
  const allowance = s.ea ? Math.min(R.employmentAllowance, ni) : 0;
  const pension = s.pension && people && each >= R.pensionTrigger
    ? people * R.pensionRate * (Math.min(each, R.pensionUpper) - R.pensionLower) : 0;
  const total = gross + ni - allowance + pension;
  return { pay, holiday, gross, each, ni, allowance, pension, total, perHour: hours ? total / (hours * weeks) : 0, allowanceLeft: s.ea ? R.employmentAllowance - allowance : 0 };
}

// Rent paid in advance: how much leaves the bank in a given week (1-based).
function rentPaidInWeek(annualRent, pay, w, weeks) {
  if (pay === "week") return annualRent / weeks;
  if (pay === "month") return (w - 1) % (weeks / 12) < 1 ? annualRent / 12 : 0; // weeks 1, 5.33.. → 1, 5, 9
  return (w - 1) % (weeks / 4) < 1 ? annualRent / 4 : 0; // quarterly: week 1, 14, …
}

// The profit and loss for a year.
export function pnl(p, { salesFactor = 1, gpShift = 0 } = {}) {
  const weeks = n(p.weeks) || 52;
  const ws = { drinks: n(p.sales.drinks) * salesFactor, food: n(p.sales.food) * salesFactor, other: n(p.sales.other) * salesFactor };
  const gpD = Math.min(100, n(p.gp.drinks) + gpShift) / 100, gpF = Math.min(100, n(p.gp.food) + gpShift) / 100;
  const sales = { drinks: ws.drinks * weeks, food: ws.food * weeks, other: ws.other * weeks };
  sales.total = sales.drinks + sales.food + sales.other;
  const cogs = { drinks: sales.drinks * (1 - gpD), food: sales.food * (1 - gpF) };
  cogs.total = cogs.drinks + cogs.food;
  const gross = sales.total - cogs.total;
  const staff = staffCost(p.staff, weeks);
  const costs = p.costs.map((c) => ({ id: c.id, label: c.label, group: c.group, value: annual(c.amount, c.per, weeks) }));
  const card = sales.total * n(p.card) / 100;
  const running = costs.reduce((t, c) => t + c.value, 0) + card;
  const beforeRent = gross - staff.total - running;
  const rent = annual(p.rent.amount, p.rent.per, weeks);
  const profit = beforeRent - rent;
  const loan = annual(p.loan.amount, p.loan.per, weeks);
  // Break-even: the weekly sales that cover every cost, with the same mix of drinks, food and other.
  const margin = sales.total ? gross / sales.total - n(p.card) / 100 : 0;
  const fixed = staff.total + (running - card) + rent;
  const breakEven = margin > 0 ? fixed / margin / weeks : null;
  return {
    weeks, sales, cogs, gross, staff, costs, card, running, beforeRent, rent, profit, loan,
    afterLoan: profit - loan, margin, fixed, breakEven,
    pct: (x) => (sales.total ? (x / sales.total) * 100 : 0),
  };
}

// Profit at different sales and GP levels. Wages stay the same (they're planned
// by hours), which is closer to real life than a fixed wage %.
export const SALES_STEPS = [-20, -10, 0, 10, 20];
export const GP_STEPS = [-4, -2, 0, 2, 4];
export function sensitivity(p) {
  return SALES_STEPS.map((s) => ({ sales: s, cells: GP_STEPS.map((g) => ({ gp: g, profit: pnl(p, { salesFactor: 1 + s / 100, gpShift: g }).profit })) }));
}

// 12-week cash view: ramp-up, opening stock, supplier credit and rent in advance.
export function cashflow(p, weeksShown = 12) {
  const base = pnl(p);
  const weeks = base.weeks;
  const c = p.cash;
  const gpD = n(p.gp.drinks) / 100, gpF = n(p.gp.food) / 100;
  const start = Math.min(100, Math.max(0, n(c.rampStart) || 100)) / 100, ramp = Math.max(0, n(c.rampWeeks));
  const lag = Math.max(0, Math.round(n(c.credit)));
  const runningWeekly = (base.running - base.card) / weeks;
  const loanAnnual = annual(p.loan.amount, p.loan.per, weeks);
  let bal = n(c.opening), stock = n(c.stock);
  const purchases = [], rows = [];
  for (let w = 1; w <= weeksShown; w++) {
    const f = ramp > 0 ? Math.min(1, start + (1 - start) * (w - 1) / ramp) : 1;
    const sd = n(p.sales.drinks) * f, sf = n(p.sales.food) * f, so = n(p.sales.other) * f;
    const sales = sd + sf + so;
    const used = sd * (1 - gpD) + sf * (1 - gpF);
    const target = used * n(c.stockWeeks);
    const buy = Math.max(0, target - (stock - used));
    stock = stock - used + buy;
    purchases.push(buy);
    const supplier = w - lag >= 1 ? purchases[w - lag - 1] : 0;
    const wages = base.staff.total / weeks;
    const card = sales * n(p.card) / 100;
    const rent = rentPaidInWeek(base.rent, p.rent.pay, w, weeks);
    const loan = p.loan.per === "week" ? loanAnnual / weeks : p.loan.per === "month" ? ((w - 1) % (weeks / 12) < 1 ? loanAnnual / 12 : 0) : (w === 1 ? loanAnnual : 0);
    const oneOff = w === 1 ? n(c.oneOff) + n(c.stock) : 0;
    const out = supplier + wages + runningWeekly + card + rent + loan + oneOff;
    const net = sales - out;
    bal += net;
    rows.push({ week: w, sales, supplier, wages, running: runningWeekly + card, rent, loan, oneOff, net, balance: bal });
  }
  const owed = purchases.slice(weeksShown - lag).reduce((t, x) => t + x, 0);
  const low = rows.reduce((m, r) => (r.balance < m.balance ? r : m), rows[0]);
  return { rows, opening: n(c.opening), closing: bal, low, owed: lag ? owed : 0, stockHeld: stock };
}

// ───────────── Tax ─────────────

export function personalAllowance(income, R = RATES) {
  return Math.max(0, R.personalAllowance - Math.max(0, income - R.paTaperFrom) / 2);
}

// Income tax on earnings or trading profit (non-dividend) plus dividends, stacked
// the HMRC way: allowance first against earnings, dividends on top.
export function incomeTax({ earnings = 0, dividends = 0 }, R = RATES) {
  const pa = personalAllowance(earnings + dividends, R);
  const taxEarn = Math.max(0, earnings - pa);
  const paLeft = Math.max(0, pa - earnings);
  const taxDiv = Math.max(0, dividends - paLeft);
  const bands = [R.basicBand, R.additionalFrom, Infinity];
  let tax = 0, pos = 0;
  const fill = (amount, rates, free = 0) => {
    let left = amount, freeLeft = free;
    for (let i = 0; i < 3 && left > 0; i++) {
      const room = Math.max(0, bands[i] - pos);
      const take = Math.min(room, left);
      const nil = Math.min(take, freeLeft);
      tax += (take - nil) * rates[i];
      freeLeft -= nil; left -= take; pos += take;
    }
  };
  fill(taxEarn, R.incomeRates);
  const earnTax = tax;
  fill(taxDiv, R.dividendRates, R.dividendAllowance);
  return { allowance: pa, earningsTax: earnTax, dividendTax: tax - earnTax, total: tax };
}

export function class4(profit, R = RATES) {
  return Math.max(0, Math.min(profit, R.niUpper) - R.niPrimary) * R.class4Rate + Math.max(0, profit - R.niUpper) * R.class4UpperRate;
}

export function employeeNi(pay, R = RATES) {
  return Math.max(0, Math.min(pay, R.niUpper) - R.niPrimary) * R.eeNiRate + Math.max(0, pay - R.niUpper) * R.eeNiUpperRate;
}

export function corporationTax(profit, associated = 1, R = RATES) {
  const k = Math.max(1, Math.round(n(associated)) || 1);
  const lower = R.ctLower / k, upper = R.ctUpper / k;
  if (profit <= 0) return 0;
  if (profit <= lower) return profit * R.ctSmallRate;
  if (profit >= upper) return profit * R.ctMainRate;
  return profit * R.ctMainRate - (upper - profit) * R.ctReliefFraction;
}

// What the owners take home, as sole traders/partners or as a limited company.
export function takeHome(p, profitOverride) {
  const res = pnl(p);
  const profit = profitOverride ?? res.profit;
  const o = p.owners;
  const count = Math.max(1, Math.round(n(o.count)) || 1);
  if (o.structure === "sole") {
    const share = Math.max(0, profit) / count;
    const it = incomeTax({ earnings: share });
    const ni = class4(share);
    return { structure: "sole", count, profit, share, incomeTax: it.total, ni, each: share - it.total - ni, total: (share - it.total - ni) * count };
  }
  const salary = Math.max(0, n(o.salary));
  const salaries = salary * count;
  const dirNiGross = count * Math.max(0, salary - RATES.erNiThreshold) * RATES.erNiRate;
  const eaLeft = p.staff.ea ? res.staff.allowanceLeft : 0;
  const dirNi = Math.max(0, dirNiGross - eaLeft);
  const beforeCt = profit - salaries - dirNi;
  const ct = corporationTax(beforeCt, o.associated);
  const afterCt = beforeCt - ct;
  const divPool = Math.max(0, afterCt - Math.max(0, n(o.buffer)));
  const div = divPool / count;
  const it = incomeTax({ earnings: salary, dividends: div });
  const eeNi = employeeNi(salary);
  const each = salary - it.earningsTax - eeNi + div - it.dividendTax;
  return {
    structure: "ltd", count, profit, salary, salaries, dirNi, beforeCt, ct, afterCt, retained: afterCt - divPool,
    dividends: div, salaryTax: it.earningsTax, eeNi, dividendTax: it.dividendTax, each, total: each * count,
    shortfall: beforeCt < 0,
  };
}

export const money0 = (x) => (x == null || !Number.isFinite(x) ? "—" : (x < 0 ? "−£" : "£") + Math.abs(Math.round(x)).toLocaleString("en-GB"));
export const round2 = r2;
