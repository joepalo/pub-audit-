// P&L planner: the maths. Pure functions, no screen code, so they can be tested.
// Works for any hospitality business and deal: fixed rent (lease, tenancy, or
// owning the building), rent as a % of sales, or a share-of-takings agreement
// (partnership, franchise, retail agreement). Figures are ex VAT unless stated.
// Tax rates are for 2026/27 (England, Wales and Northern Ireland income tax).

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
  vatStandard: 20,
};

export const SOURCES = [
  ["National Living Wage", "https://www.gov.uk/national-minimum-wage-rates"],
  ["Employer National Insurance and Employment Allowance", "https://www.gov.uk/guidance/rates-and-thresholds-for-employers-2026-to-2027"],
  ["Workplace pensions", "https://www.gov.uk/workplace-pensions-employers"],
  ["Income Tax rates", "https://www.gov.uk/income-tax-rates"],
  ["Tax on dividends", "https://www.gov.uk/tax-on-dividends"],
  ["Self-employed National Insurance", "https://www.gov.uk/self-employed-national-insurance-rates"],
  ["Corporation Tax and marginal relief", "https://www.gov.uk/guidance/corporation-tax-marginal-relief"],
  ["VAT returns and payment deadlines", "https://www.gov.uk/vat-returns"],
  ["VAT on food and drink (catering)", "https://www.gov.uk/guidance/catering-takeaway-food-and-vat-notice-7091"],
  ["Business rates", "https://www.gov.uk/calculate-your-business-rates"],
];

export const PERIODS = { week: "a week", month: "a month", year: "a year" };
export const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export const DEALS = {
  fixed: "Fixed rent",
  turnover: "Rent as a % of sales",
  share: "Share of takings (partnership, franchise)",
};

// Example seasonal patterns (each month as a % of an average month). Made up to
// show the idea: replace with your own history.
export const SEASONS = {
  flat: { label: "Even all year", m: [100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100, 100] },
  pub: { label: "Typical pub", m: [82, 85, 95, 100, 105, 105, 108, 108, 95, 100, 100, 117] },
  summer: { label: "Busy summer (garden, seaside)", m: [70, 72, 85, 100, 115, 125, 135, 135, 110, 90, 80, 83] },
  winter: { label: "Busy winter (city, Christmas)", m: [80, 88, 95, 95, 95, 90, 90, 90, 100, 108, 119, 150] },
};

export const COST_GROUPS = [
  ["premises", "The building"],
  ["licences", "Licences and subscriptions"],
  ["running", "Running the business"],
];

const C = (id, group, label, amount, per, vat, help = "") => ({ id, group, label, amount, per, vat, payer: "you", help });
const BASE_COSTS = () => [
  C("energy", "premises", "Gas, electricity and water", 450, "week", true, "Usually the biggest bill after wages and rent. Ask for the last 12 months of bills."),
  C("rates", "premises", "Business rates", 3000, "year", false, "Rateable value × the multiplier, less any relief. Check on GOV.UK and ask the council what you'll pay."),
  C("repairs", "premises", "Repairs and maintenance", 100, "week", true, "Fridges, glasswashers, the cellar cooler and the odd plumber. Allow more in year one."),
  C("insurance", "premises", "Insurance", 2400, "year", false, "Contents, stock, public and employer's liability, business interruption. No VAT (insurance premium tax instead)."),
  C("cleaning", "premises", "Cleaning and waste", 80, "week", true, "Bin and glass collections, food waste, cleaning products."),
  C("music", "licences", "Music licence (PPL PRS)", 1800, "year", true, "Needed to play recorded or live music to the public."),
  C("premlicence", "licences", "Premises licence annual fee", 190, "year", false, "Set by the property's rateable value band."),
  C("tvlicence", "licences", "TV licence", 180, "year", false, "£180 a year from April 2026 if you show live TV."),
  C("paytv", "licences", "Sports TV (Sky, TNT)", 0, "month", true, "Commercial packages are priced by size. Get a written quote."),
  C("phone", "licences", "Phone and internet", 60, "month", true),
  C("software", "licences", "Till, booking and software", 80, "month", true, "EPOS, booking system, rota and accounts software."),
  C("marketing", "running", "Marketing and events", 150, "week", true, "Quiz prizes, bands, posters, social media ads."),
  C("consumables", "running", "Consumables", 50, "week", true, "Napkins, blue roll, line cleaner, cellar gas."),
  C("compliance", "running", "Compliance and safety", 50, "week", true, "Fire alarm servicing, gas safety, pest control, electrical testing."),
  C("fees", "running", "Accountant and bookkeeping", 400, "month", true),
  C("other", "running", "Other and contingency", 40, "week", true, "Something always comes up."),
];

const S = (id, label, weekly, gp, vat = 20, costVat = 20) => ({ id, label, weekly, gp, vat, costVat });
const R = (id, role, hours, rate, people) => ({ id, role, hours, rate, people });
const START = () => [
  { id: "deposit", label: "Deposit or rent bond", amount: 7500 },
  { id: "ingoing", label: "Fixtures, fittings and ingoing costs", amount: 5000 },
  { id: "legal", label: "Legal and professional fees", amount: 2500 },
  { id: "training", label: "Training and licences", amount: 500 },
  { id: "kit", label: "Small kit, glassware, uniforms", amount: 1500 },
  { id: "launch", label: "Launch and marketing", amount: 1000 },
];

// Templates: made-up starting points for different businesses.
export const TEMPLATES = {
  wet: {
    label: "Wet-led pub", name: "The Fox & Lantern (example)", season: "pub",
    sales: [S("draught", "Draught beer and cider", 4000, 55), S("packaged", "Bottles and cans", 700, 60), S("wine", "Wine", 600, 65), S("spirits", "Spirits and mixers", 1200, 68), S("soft", "Soft and hot drinks", 400, 75), S("food", "Food", 1200, 62, 20, 0), S("machines", "Machines (net take)", 150, 100, 0, 0)],
    staff: [R("bar", "Bar team", 130, 12.85, 6), R("sup", "Supervisor", 40, 14, 1)],
    rent: 30000,
  },
  food: {
    label: "Food-led pub", name: "The Plough (example)", season: "pub",
    sales: [S("drinks", "Drinks", 4200, 62), S("food", "Food", 5500, 66, 20, 0), S("other", "Functions and room hire", 300, 100, 20, 0)],
    staff: [R("bar", "Bar and floor", 120, 12.8, 6), R("chef", "Chefs", 70, 14.5, 3), R("kp", "Kitchen porter", 30, 12.71, 2)],
    rent: 42000,
  },
  rooms: {
    label: "Pub with rooms", name: "The Old Bell (example)", season: "summer",
    sales: [S("drinks", "Drinks", 4500, 60), S("food", "Food", 3500, 65, 20, 0), S("rooms", "Rooms", 2200, 82)],
    staff: [R("bar", "Bar and floor", 120, 12.8, 6), R("chef", "Kitchen", 60, 14, 2), R("hk", "Housekeeping", 30, 12.71, 2)],
    rent: 48000,
  },
  bar: {
    label: "Bar or cocktail bar", name: "Copper & Ash (example)", season: "winter",
    sales: [S("cocktails", "Cocktails and spirits", 4500, 76), S("beer", "Beer and cider", 1800, 58), S("wine", "Wine and fizz", 900, 65), S("snacks", "Bar snacks", 250, 65, 20, 0)],
    staff: [R("bar", "Bartenders", 110, 13.2, 6), R("mgr", "Bar supervisor", 45, 14.5, 1)],
    rent: 36000,
  },
  restaurant: {
    label: "Restaurant", name: "Salt Kitchen (example)", season: "winter",
    sales: [S("food", "Food", 8000, 70, 20, 0), S("drinks", "Drinks", 2800, 66)],
    staff: [R("foh", "Front of house", 120, 12.8, 6), R("chef", "Chefs", 100, 15, 4), R("kp", "Kitchen porter", 30, 12.71, 2)],
    rent: 55000,
  },
  cafe: {
    label: "Café or coffee shop", name: "Morning Room (example)", season: "summer",
    sales: [S("coffee", "Coffee and hot drinks", 2400, 80, 20, 0), S("food", "Food and cakes", 1800, 65, 20, 0), S("cold", "Cold drinks", 400, 60)],
    staff: [R("barista", "Baristas", 80, 12.71, 4), R("lead", "Shift lead", 30, 13.5, 1)],
    rent: 22000, costScale: 0.55,
  },
};

export function examplePlan(type = "wet") {
  const t = TEMPLATES[type] || TEMPLATES.wet;
  const costs = BASE_COSTS().map((c) => (t.costScale && c.per !== "year" ? { ...c, amount: Math.round((c.amount * t.costScale) / 5) * 5 } : c));
  if (type === "rooms") costs.push(C("laundry", "running", "Laundry and room supplies", 120, "week", true), C("ota", "running", "Booking site commission", 600, "month", true, "Booking.com and the like take 15–18% of bookings they bring in."));
  if (type === "cafe" || type === "restaurant") costs.splice(costs.findIndex((c) => c.id === "paytv"), 1);
  return {
    v: 2,
    id: `p-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`,
    name: t.name, type,
    weeks: 52, openMonth: 3, vatRegistered: true,
    sales: t.sales.map((x) => ({ ...x })),
    season: [...SEASONS[t.season].m],
    staff: { lines: t.staff.map((x) => ({ ...x })), holiday: true, pension: true, ea: true },
    costs,
    card: 1.5,
    deal: { type: "fixed", rent: t.rent, rentPer: "year", rentPay: "quarter", rentVat: true, pct: 15, base: 0, share: 25, fee: 0, feePer: "month", stockBy: "company", staffBy: "you" },
    startup: START(),
    funding: { own: 40000, loan: 0, rate: 8, years: 5 },
    cash: { stock: 5000, stockWeeks: 1.5, credit: 1, rampStart: 80, rampWeeks: 6 },
    owners: { structure: "ltd", count: 2, salary: 12570, buffer: 5000, associated: 1 },
  };
}

export function blankPlan(type = "wet") {
  const p = examplePlan(type);
  p.name = "";
  p.sales = p.sales.map((x) => ({ ...x, weekly: "" }));
  p.staff.lines = p.staff.lines.map((x) => ({ ...x, hours: "", people: "" }));
  p.costs = p.costs.map((x) => ({ ...x, amount: "" }));
  p.deal.rent = "";
  p.startup = p.startup.map((x) => ({ ...x, amount: "" }));
  p.funding = { ...p.funding, own: "", loan: "" };
  p.cash = { ...p.cash, stock: "" };
  p.season = [...SEASONS.flat.m];
  return p;
}

// Plans saved before the planner had sales lines and deal types.
export function upgrade(old) {
  if (!old || old.v === 2) return old;
  const p = examplePlan("wet");
  p.name = old.name || ""; p.weeks = old.weeks || 52;
  if (old.sales) p.sales = [S("drinks", "Drinks", old.sales.drinks, old.gp?.drinks ?? 58), S("food", "Food", old.sales.food, old.gp?.food ?? 65, 20, 0), S("other", "Other", old.sales.other, 100, 20, 0)];
  if (old.staff) p.staff = { lines: [R("team", "Team", old.staff.hours, old.staff.rate, old.staff.people)], holiday: !!old.staff.holiday, pension: !!old.staff.pension, ea: !!old.staff.ea };
  if (Array.isArray(old.costs)) p.costs = old.costs.map((c) => ({ vat: true, payer: "you", ...c }));
  if (old.card != null) p.card = old.card;
  if (old.rent) Object.assign(p.deal, { rent: old.rent.amount, rentPer: old.rent.per, rentPay: old.rent.pay });
  if (old.cash) p.cash = { stock: old.cash.stock, stockWeeks: old.cash.stockWeeks, credit: old.cash.credit, rampStart: old.cash.rampStart, rampWeeks: old.cash.rampWeeks };
  if (old.cash) { p.startup = [{ id: "oneoff", label: "Start-up costs", amount: old.cash.oneOff }]; p.funding = { own: (Number(old.cash.opening) || 0) + (Number(old.cash.oneOff) || 0), loan: 0, rate: 8, years: 5 }; }
  if (old.owners) p.owners = { ...p.owners, ...old.owners };
  p.season = [...SEASONS.flat.m];
  return p;
}

// ───────────── Helpers ─────────────

const n = (v) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

export function annual(amount, per, weeks = 52) {
  const a = n(amount);
  return per === "week" ? a * weeks : per === "month" ? a * 12 : a;
}

// Seasonal pattern rescaled so it averages 100%: it moves sales between months
// without changing the year's total.
export function seasonFactors(season) {
  const m = Array.from({ length: 12 }, (_, i) => Math.max(0, n(season?.[i] ?? 100)));
  const avg = m.reduce((t, x) => t + x, 0) / 12;
  return avg > 0 ? m.map((x) => x / avg) : m.map(() => 1);
}

// Loan repayments: equal monthly payments (repayment mortgage style).
export function loanSchedule(f, months = 12) {
  const L = Math.max(0, n(f?.loan)), years = Math.max(0, n(f?.years)), r = Math.max(0, n(f?.rate)) / 1200;
  const term = Math.round(years * 12);
  if (!L || !term) return { payment: 0, rows: Array.from({ length: months }, () => ({ payment: 0, interest: 0, capital: 0 })), interest: 0, capital: 0, left: L };
  const pay = r ? (L * r) / (1 - Math.pow(1 + r, -term)) : L / term;
  let bal = L; const rows = [];
  for (let i = 0; i < months; i++) {
    if (i >= term || bal <= 0) { rows.push({ payment: 0, interest: 0, capital: 0 }); continue; }
    const interest = bal * r, capital = Math.min(bal, pay - interest);
    bal -= capital; rows.push({ payment: interest + capital, interest, capital });
  }
  return { payment: pay, rows, interest: rows.reduce((t, x) => t + x.interest, 0), capital: rows.reduce((t, x) => t + x.capital, 0), left: bal };
}

// Staff by role: pay, holiday pay, employer NI (per person, so it's worked out
// role by role), the Employment Allowance and employer pension.
export function staffCost(st, weeks = 52, R2 = RATES) {
  const out = { lines: [], pay: 0, holiday: 0, gross: 0, ni: 0, pension: 0, hours: 0 };
  for (const l of st?.lines || []) {
    const hours = n(l.hours), rate = n(l.rate), people = Math.max(0, Math.round(n(l.people)));
    const pay = hours * rate * weeks;
    const holiday = st.holiday ? pay * R2.holidayAccrual : 0;
    const gross = pay + holiday;
    const each = people ? gross / people : 0;
    const ni = people ? people * Math.max(0, each - R2.erNiThreshold) * R2.erNiRate : 0;
    const pension = st.pension && people && each >= R2.pensionTrigger ? people * R2.pensionRate * (Math.min(each, R2.pensionUpper) - R2.pensionLower) : 0;
    out.lines.push({ role: l.role, pay, holiday, ni, pension, total: gross + ni + pension, each });
    out.pay += pay; out.holiday += holiday; out.gross += gross; out.ni += ni; out.pension += pension; out.hours += hours;
  }
  out.allowance = st?.ea ? Math.min(R2.employmentAllowance, out.ni) : 0;
  out.allowanceLeft = st?.ea ? R2.employmentAllowance - out.allowance : 0;
  out.total = out.gross + out.ni - out.allowance + out.pension;
  out.perHour = out.hours ? out.total / (out.hours * weeks) : 0;
  return out;
}

const isShare = (p) => p.deal?.type === "share";
const youPay = (p, c) => !isShare(p) || c.payer !== "company";
const stockYou = (p) => !isShare(p) || p.deal.stockBy === "you";
const staffYou = (p) => !isShare(p) || p.deal.staffBy !== "company";

// ───────────── The year's P&L (a normal year: no ramp-up) ─────────────

export function pnl(p, { salesFactor = 1, gpShift = 0 } = {}) {
  const weeks = n(p.weeks) || 52;
  const lines = p.sales.map((l) => {
    const sales = n(l.weekly) * salesFactor * weeks;
    const gp = Math.min(100, n(l.gp) + gpShift) / 100;
    return { id: l.id, label: l.label, sales, cost: sales * (1 - gp), vat: n(l.vat), costVat: n(l.costVat) };
  });
  const salesTotal = lines.reduce((t, x) => t + x.sales, 0);
  const share = isShare(p);
  const income = share ? (salesTotal * n(p.deal.share)) / 100 : salesTotal;
  const cogs = stockYou(p) ? lines.reduce((t, x) => t + x.cost, 0) : 0;
  const gross = income - cogs;
  const staff = staffYou(p) ? staffCost(p.staff, weeks) : staffCost({ lines: [] }, weeks);
  const costs = p.costs.map((c) => ({ id: c.id, label: c.label, group: c.group, vat: !!c.vat, value: youPay(p, c) ? annual(c.amount, c.per, weeks) : 0 }));
  const card = share ? 0 : (salesTotal * n(p.card)) / 100;
  const running = costs.reduce((t, c) => t + c.value, 0) + card;
  const beforeRent = gross - staff.total - running;
  const d = p.deal || {};
  const rent = d.type === "turnover" ? Math.max(annual(d.base, "year", weeks), (salesTotal * n(d.pct)) / 100)
    : d.type === "share" ? annual(d.fee, d.feePer, weeks)
    : annual(d.rent, d.rentPer, weeks);
  const loan = loanSchedule(p.funding);
  const interest = loan.interest;
  const profit = beforeRent - rent - interest;
  return {
    weeks, lines, salesTotal, income, share, cogs, gross, staff, costs, card, running, beforeRent, rent, interest, profit, loan,
    afterLoan: profit - loan.capital,
    pct: (x) => (salesTotal ? (x / salesTotal) * 100 : 0),
  };
}

// The weekly sales (same mix) where profit is zero.
export function breakEven(p) {
  const weekly = p.sales.reduce((t, l) => t + n(l.weekly), 0);
  if (!weekly) return null;
  const f = (k) => pnl(p, { salesFactor: k }).profit;
  let lo = 0, hi = 1;
  while (f(hi) < 0 && hi < 64) hi *= 2;
  if (f(hi) < 0) return null;
  if (f(lo) >= 0) return 0;
  for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (f(mid) < 0) lo = mid; else hi = mid; }
  return hi * weekly;
}

export const SALES_STEPS = [-20, -10, 0, 10, 20];
export const GP_STEPS = [-4, -2, 0, 2, 4];
export function sensitivity(p) {
  return SALES_STEPS.map((s) => ({ sales: s, cells: GP_STEPS.map((g) => ({ gp: g, profit: pnl(p, { salesFactor: 1 + s / 100, gpShift: g }).profit })) }));
}

// ───────────── Ramp-up ─────────────

const rampStartF = (c) => Math.min(100, Math.max(0, n(c.rampStart) || 100)) / 100;
export function rampWeek(c, w) { // w = 0-based week
  const start = rampStartF(c), ramp = Math.max(0, n(c.rampWeeks));
  return ramp > 0 ? Math.min(1, start + (1 - start) * w / ramp) : 1;
}
function rampMonth(c, m, wpm) { // exact average of the slow-start line over the month
  const s = rampStartF(c), R = Math.max(0, n(c.rampWeeks)), a = m * wpm, b = a + wpm;
  if (!(R > 0)) return 1;
  if (b <= R) return s + ((1 - s) * (a + b)) / (2 * R);
  if (a >= R) return 1;
  return ((R - a) * (s + ((1 - s) * (a + R)) / (2 * R)) + (b - R)) / (b - a);
}

// ───────────── First year, month by month (with seasons, ramp-up and VAT) ─────────────

export function months(p) {
  const base = pnl(p);
  const weeks = base.weeks, wpm = weeks / 12;
  const sf = seasonFactors(p.season);
  const open = Math.max(0, Math.min(11, Math.round(n(p.openMonth))));
  const share = base.share, d = p.deal || {};
  const vatOn = !!p.vatRegistered;
  const loan = base.loan;
  const vatCosts = base.costs.filter((c) => c.vat).reduce((t, c) => t + c.value, 0);
  const rows = [];
  let vatHeld = 0;
  for (let i = 0; i < 12; i++) {
    const cal = (open + i) % 12;
    const k = sf[cal] * rampMonth(p.cash || {}, i, wpm);
    const lines = p.sales.map((l) => { const s = n(l.weekly) * wpm * k; return { s, c: s * (1 - Math.min(100, n(l.gp)) / 100), vat: n(l.vat), cv: n(l.costVat) }; });
    const sales = lines.reduce((t, x) => t + x.s, 0);
    const income = share ? (sales * n(d.share)) / 100 : sales;
    const cogs = stockYou(p) ? lines.reduce((t, x) => t + x.c, 0) : 0;
    const staff = base.staff.total / 12;
    const costs = (base.running - base.card) / 12;
    const card = share ? 0 : (sales * n(p.card)) / 100;
    const rent = d.type === "turnover" ? Math.max(annual(d.base, "year") / 12, (sales * n(d.pct)) / 100) : base.rent / 12;
    const interest = loan.rows[i].interest;
    const profit = income - cogs - staff - costs - card - rent - interest;
    let vatOut = 0, vatIn = 0;
    if (vatOn) {
      vatOut = share ? income * RATES.vatStandard / 100 : lines.reduce((t, x) => t + x.s * x.vat / 100, 0);
      vatIn = (stockYou(p) ? lines.reduce((t, x) => t + x.c * x.cv / 100, 0) : 0) + vatCosts / 12 * RATES.vatStandard / 100
        + (d.rentVat ? rent * RATES.vatStandard / 100 : 0);
    }
    vatHeld += vatOut - vatIn;
    rows.push({ i, label: MONTHS[cal], sales, income, cogs, staff, costs, card, rent, interest, profit, vatOut, vatIn, vatNet: vatOut - vatIn, k });
  }
  const sum = (key) => rows.reduce((t, r) => t + r[key], 0);
  return { rows, sales: sum("sales"), income: sum("income"), profit: sum("profit"), vatOut: sum("vatOut"), vatIn: sum("vatIn"), vatNet: sum("vatNet"), open };
}

// Money in and out of the bank, month by month, for the first year.
export function cashMonths(p) {
  const m = months(p), base = pnl(p);
  const weeks = base.weeks, wpm = weeks / 12, d = p.deal || {};
  const c = p.cash || {};
  const startup = startupTotal(p);
  const opening = n(p.funding?.own) + n(p.funding?.loan) - startup;
  const f = Math.min(1, Math.max(0, n(c.credit)) / wpm); // share of a month's purchases paid next month
  let stock = stockYou(p) ? n(c.stock) : 0, bal = opening, prevBuy = 0, vatQ = 0;
  const rows = [];
  for (const r of m.rows) {
    const target = stockYou(p) ? (r.cogs / wpm) * n(c.stockWeeks) : 0;
    const buy = stockYou(p) ? Math.max(0, target - (stock - r.cogs)) : 0;
    stock = stock - r.cogs + buy;
    const suppliers = buy * (1 - f) + prevBuy * f + (r.i === 0 && stockYou(p) ? n(c.stock) : 0);
    prevBuy = buy;
    let rentPaid;
    if (d.type === "fixed" || !d.type) rentPaid = d.rentPay === "quarter" ? (r.i % 3 === 0 ? base.rent / 4 : 0) : base.rent / 12;
    else rentPaid = r.rent;
    const loanPaid = base.loan.rows[r.i].payment;
    // VAT: collected from customers less VAT paid on purchases is held, then paid to
    // HMRC 1 month and 7 days after each quarter ends (months 5, 8 and 11).
    vatQ += r.vatNet;
    const vatPaid = r.i % 3 === 1 && r.i >= 4 ? rows[r.i - 2].vatQuarter : 0;
    const net = r.income + r.vatNet - suppliers - r.staff - r.costs - r.card - rentPaid - loanPaid - vatPaid;
    bal += net;
    const row = { i: r.i, label: r.label, sales: r.income, vat: r.vatNet, suppliers, staff: r.staff, bills: r.costs + r.card, rent: rentPaid, loan: loanPaid, vatPaid, net, balance: bal, vatQuarter: 0 };
    if (r.i % 3 === 2) { row.vatQuarter = vatQ; vatQ = 0; }
    rows.push(row);
  }
  const paidVat = rows.reduce((t, r) => t + r.vatPaid, 0);
  const low = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0]);
  return { rows, opening, startup, closing: bal, low, vatOwed: m.vatNet - paidVat, suppliersOwed: prevBuy * f, loanLeft: base.loan.left };
}

// First 12 weeks, week by week: the tightest stretch for most new openings.
export function cashWeeks(p, weeksShown = 12) {
  const base = pnl(p);
  const weeks = base.weeks, d = p.deal || {};
  const c = p.cash || {};
  const sf = seasonFactors(p.season);
  const open = Math.max(0, Math.min(11, Math.round(n(p.openMonth))));
  const lag = Math.max(0, Math.round(n(c.credit)));
  const runningWeekly = (base.running - base.card) / weeks;
  const vatCostsWeekly = base.costs.filter((c) => c.vat).reduce((t, c) => t + c.value, 0) / weeks;
  let bal = n(p.funding?.own) + n(p.funding?.loan) - startupTotal(p);
  let stock = stockYou(p) ? n(c.stock) : 0;
  const purchases = [], rows = [];
  let vatHeld = 0;
  for (let w = 1; w <= weeksShown; w++) {
    const cal = (open + Math.floor((w - 1) / (weeks / 12))) % 12;
    const k = rampWeek(c, w - 1) * sf[cal];
    const lines = p.sales.map((l) => { const s = n(l.weekly) * k; return { s, c: s * (1 - Math.min(100, n(l.gp)) / 100), vat: n(l.vat), cv: n(l.costVat) }; });
    const sales = lines.reduce((t, x) => t + x.s, 0);
    const income = isShare(p) ? (sales * n(d.share)) / 100 : sales;
    const used = stockYou(p) ? lines.reduce((t, x) => t + x.c, 0) : 0;
    const target = used * n(c.stockWeeks);
    const buy = stockYou(p) ? Math.max(0, target - (stock - used)) : 0;
    stock = stock - used + buy;
    purchases.push(buy);
    const supplier = (w - lag >= 1 ? purchases[w - lag - 1] : 0) + (w === 1 && stockYou(p) ? n(c.stock) : 0);
    const staff = base.staff.total / weeks;
    const card = isShare(p) ? 0 : (sales * n(p.card)) / 100;
    let rent;
    if (d.type === "turnover") rent = Math.max(annual(d.base, "year") / weeks, (sales * n(d.pct)) / 100);
    else if (d.type === "share") rent = base.rent / weeks;
    else if (d.rentPay === "week") rent = base.rent / weeks;
    else if (d.rentPay === "month") rent = (w - 1) % (weeks / 12) < 1 ? base.rent / 12 : 0;
    else rent = (w - 1) % (weeks / 4) < 1 ? base.rent / 4 : 0;
    const loan = (w - 1) % (weeks / 12) < 1 ? base.loan.rows[Math.floor((w - 1) / (weeks / 12))].payment : 0;
    if (p.vatRegistered) {
      const vatOut = isShare(p) ? income * RATES.vatStandard / 100 : lines.reduce((t, x) => t + x.s * x.vat / 100, 0);
      const vatIn = (stockYou(p) ? lines.reduce((t, x) => t + x.c * x.cv / 100, 0) : 0)
        + vatCostsWeekly * RATES.vatStandard / 100
        + (!isShare(p) && d.rentVat ? rent * RATES.vatStandard / 100 : 0);
      vatHeld += vatOut - vatIn;
    }
    const net = income - supplier - staff - runningWeekly - card - rent - loan;
    bal += net;
    rows.push({ week: w, sales: income, supplier, staff, bills: runningWeekly + card, rent, loan, net, balance: bal });
  }
  const owed = lag ? purchases.slice(weeksShown - lag).reduce((t, x) => t + x, 0) : 0;
  const low = rows.reduce((a, r) => (r.balance < a.balance ? r : a), rows[0]);
  return { rows, opening: n(p.funding?.own) + n(p.funding?.loan) - startupTotal(p), closing: bal, low, owed, vatHeld };
}

export const startupTotal = (p) => (p.startup || []).reduce((t, x) => t + n(x.amount), 0);

// What it takes to open: the start-up list, opening stock and a buffer to cover
// the lowest point in the bank.
export function moneyNeeded(p) {
  const s = startupTotal(p), stock = stockYou(p) ? n(p.cash?.stock) : 0;
  const have = n(p.funding?.own) + n(p.funding?.loan);
  const wk = cashWeeks(p), mo = cashMonths(p);
  const low = Math.min(wk.low.balance, mo.low.balance);
  const buffer = Math.max(0, have - low - s - stock);
  const total = s + stock + buffer;
  const short = Math.max(0, total - have);
  return { startup: s, stock, buffer, have, low, short, total };
}

// ───────────── Tax ─────────────

export function personalAllowance(income, R2 = RATES) {
  return Math.max(0, R2.personalAllowance - Math.max(0, income - R2.paTaperFrom) / 2);
}

export function incomeTax({ earnings = 0, dividends = 0 }, R2 = RATES) {
  const pa = personalAllowance(earnings + dividends, R2);
  const taxEarn = Math.max(0, earnings - pa);
  const paLeft = Math.max(0, pa - earnings);
  const taxDiv = Math.max(0, dividends - paLeft);
  const bands = [R2.basicBand, R2.additionalFrom, Infinity];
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
  fill(taxEarn, R2.incomeRates);
  const earnTax = tax;
  fill(taxDiv, R2.dividendRates, R2.dividendAllowance);
  return { allowance: pa, earningsTax: earnTax, dividendTax: tax - earnTax, total: tax };
}

export function class4(profit, R2 = RATES) {
  return Math.max(0, Math.min(profit, R2.niUpper) - R2.niPrimary) * R2.class4Rate + Math.max(0, profit - R2.niUpper) * R2.class4UpperRate;
}

export function employeeNi(pay, R2 = RATES) {
  return Math.max(0, Math.min(pay, R2.niUpper) - R2.niPrimary) * R2.eeNiRate + Math.max(0, pay - R2.niUpper) * R2.eeNiUpperRate;
}

export function corporationTax(profit, associated = 1, R2 = RATES) {
  const k = Math.max(1, Math.round(n(associated)) || 1);
  const lower = R2.ctLower / k, upper = R2.ctUpper / k;
  if (profit <= 0) return 0;
  if (profit <= lower) return profit * R2.ctSmallRate;
  if (profit >= upper) return profit * R2.ctMainRate;
  return profit * R2.ctMainRate - (upper - profit) * R2.ctReliefFraction;
}

export function takeHome(p, profitOverride) {
  const res = pnl(p);
  const profit = profitOverride ?? res.profit;
  const o = p.owners;
  const count = Math.max(1, Math.round(n(o.count)) || 1);
  if (o.structure === "sole") {
    const share = Math.max(0, profit) / count;
    const it = incomeTax({ earnings: share });
    const ni = class4(share);
    return { structure: "sole", count, profit, share, incomeTax: it.total, ni, each: share - it.total - ni, total: (share - it.total - ni) * count, loanCapital: res.loan.capital };
  }
  const salary = Math.max(0, n(o.salary));
  const salaries = salary * count;
  const dirNiGross = count * Math.max(0, salary - RATES.erNiThreshold) * RATES.erNiRate;
  const eaLeft = p.staff.ea ? (res.staff.allowanceLeft ?? RATES.employmentAllowance) : 0;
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
    shortfall: beforeCt < 0, loanCapital: res.loan.capital,
  };
}

export const NLW_2027 = {
  effective: "1 April 2027",
  adult21: 13.21,
  age18to20: 11.27,
  under18: 8.31,
  current2026: 12.71,
  source: "https://www.gov.uk/government/news/lpc-recommendations-take-the-national-living-wage-to-1321",
};

// Pure April 2027 stress test: clones plan without mutating it, lifts any staff row
// paid >0 and below £13.21 to £13.21, and compares full Year 1 staff cost + profit.
export function nlw2027Impact(plan) {
  const baseRes = pnl(plan);
  const liftedPlan = structuredClone(plan);
  let affectedLines = 0;
  for (const line of liftedPlan.staff?.lines || []) {
    const rate = Number(line.rate);
    const hours = Number(line.hours);
    if (rate > 0 && rate < NLW_2027.adult21) {
      line.rate = NLW_2027.adult21;
      if (hours > 0) affectedLines++;
    }
  }
  const liftedRes = pnl(liftedPlan);
  return {
    affectedLines,
    weeklyWageDelta: (liftedRes.staff.total - baseRes.staff.total) / Math.max(1, Number(plan.weeks) || 52),
    annualStaffDelta: liftedRes.staff.total - baseRes.staff.total,
    annualProfitDelta: liftedRes.profit - baseRes.profit,
    currentProfit: baseRes.profit,
    projectedProfit: liftedRes.profit,
    liftedPlan,
  };
}

export const money0 = (x) => (x == null || !Number.isFinite(x) ? "—" : (x < 0 ? "−£" : "£") + Math.abs(Math.round(x)).toLocaleString("en-GB"));
