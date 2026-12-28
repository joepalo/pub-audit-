// GP and tronc calculators. Pure functions, no browser APIs, so they can be tested.
// Money is worked in pence internally to avoid rounding drift.

export const VAT_DEFAULT = 20;
const PINT_L = 0.568261;
const GALLON_L = 4.54609;

const pence = (pounds) => Math.round(Number(pounds || 0) * 100);
const r1 = (n) => Math.round(n * 10) / 10;

// ───────────── GP ─────────────

// GP on one item. Selling price includes VAT; cost excludes VAT (as on supplier invoices).
export function gp({ cost, price, vat = VAT_DEFAULT }) {
  const c = Number(cost), p = Number(price), v = Number(vat) / 100;
  if (!(p > 0) || !(c >= 0)) return null;
  const net = p / (1 + v);
  const cash = net - c;
  return { net, vatAmount: p - net, cash, pct: (cash / net) * 100, costPct: (c / net) * 100 };
}

// Selling price (inc. VAT) needed to hit a target GP %, rounded up to the next 5p
// so the menu price never undershoots the target.
export function priceForTarget({ cost, target, vat = VAT_DEFAULT }) {
  const c = Number(cost), t = Number(target) / 100, v = Number(vat) / 100;
  if (!(c > 0) || !(t < 1) || t < 0) return null;
  const exact = (c / (1 - t)) * (1 + v);
  const menu = Math.ceil(Math.round(exact * 1000) / 1000 / 0.05) * 0.05;
  return { exact, menu: Math.round(menu * 100) / 100 };
}

// Drinks: what one serve costs, from the container cost and size.
// kind: "draught" (size in litres or gallons, serve in pints), "spirit" or "wine"
// (bottle in ml, serve in ml), "pack" (cost per case, units per case).
export const DRINK_PRESETS = {
  draught: [
    { label: "11 gallon keg", size: 11, unit: "gal" },
    { label: "50 litre keg", size: 50, unit: "l" },
    { label: "30 litre keg", size: 30, unit: "l" },
    { label: "20 litre keg", size: 20, unit: "l" },
    { label: "9 gallon cask (firkin)", size: 9, unit: "gal" },
  ],
  serves: {
    draught: [{ label: "Pint", value: 1 }, { label: "Half", value: 0.5 }, { label: "Two-thirds", value: 2 / 3 }],
    spirit: [{ label: "25ml", value: 25 }, { label: "35ml", value: 35 }, { label: "50ml double", value: 50 }],
    wine: [{ label: "125ml", value: 125 }, { label: "175ml", value: 175 }, { label: "250ml", value: 250 }, { label: "Bottle (750ml)", value: 750 }],
  },
};

export function servesPerContainer({ kind, size, unit = "l", serve, units }) {
  if (kind === "pack") return Number(units) > 0 ? Number(units) : null;
  if (kind === "draught") {
    const litres = Number(size) * (unit === "gal" ? GALLON_L : 1);
    const pints = litres / PINT_L;
    return Number(serve) > 0 && litres > 0 ? pints / Number(serve) : null;
  }
  // spirit and wine: size and serve both in ml
  return Number(size) > 0 && Number(serve) > 0 ? Number(size) / Number(serve) : null;
}

export function drinkGp({ kind, containerCost, size, unit, serve, units, wastage = 0, price, vat = VAT_DEFAULT }) {
  const n = servesPerContainer({ kind, size, unit, serve, units });
  if (!n || !(Number(containerCost) > 0)) return null;
  const sellable = n * (1 - Number(wastage || 0) / 100);
  if (!(sellable > 0)) return null;
  const costPerServe = Number(containerCost) / sellable;
  return { serves: n, sellable, costPerServe, ...(Number(price) > 0 ? gp({ cost: costPerServe, price, vat }) : {}) };
}

// ───────────── Tronc ─────────────

export const DEFAULT_ROLES = [
  { id: "bar", name: "Bar", weight: 1, included: true },
  { id: "floor", name: "Floor", weight: 1, included: true },
  { id: "kitchen", name: "Kitchen", weight: 1, included: true },
  { id: "kp", name: "Kitchen porter", weight: 1, included: true },
  { id: "super", name: "Supervisor", weight: 1.2, included: true },
  { id: "manager", name: "Manager", weight: 1, included: false },
];

// Split a pot between people by points = hours × role weight.
// method "hours" ignores weights (everyone's hour is worth the same).
// Payouts are in whole pence and always add up to the pot exactly: each person
// gets their share rounded down, then the leftover pennies go to the largest
// remainders (ties to the most hours, then by name, so it's repeatable).
export function splitTronc({ pot, people, roles, method = "weighted" }) {
  const total = pence(pot);
  const roleBy = new Map((roles || []).map((r) => [r.id, r]));
  const rows = (people || []).map((p, i) => {
    const role = roleBy.get(p.role);
    const hours = Math.max(0, Number(p.hours) || 0);
    const included = p.included !== false && (role ? role.included !== false : true);
    const weight = method === "hours" ? 1 : Math.max(0, Number(role?.weight ?? 1));
    return { i, name: p.name || `Person ${i + 1}`, role: role?.name || "", hours, weight, included, points: included ? hours * weight : 0 };
  });
  const points = rows.reduce((t, r) => t + r.points, 0);
  if (!(total > 0) || !(points > 0)) {
    return { total: total / 100, points, rows: rows.map((r) => ({ ...r, pay: 0, pct: 0, perHour: 0 })), leftover: total / 100 };
  }
  const exact = rows.map((r) => (r.points / points) * total);
  const base = exact.map(Math.floor);
  let left = total - base.reduce((a, b) => a + b, 0);
  const order = rows
    .map((r, k) => ({ k, rem: exact[k] - base[k], hours: r.hours, name: r.name }))
    .filter((x) => rows[x.k].points > 0)
    .sort((a, b) => b.rem - a.rem || b.hours - a.hours || a.name.localeCompare(b.name));
  for (let j = 0; left > 0 && order.length; j = (j + 1) % order.length, left--) base[order[j].k]++;
  const out = rows.map((r, k) => ({
    ...r,
    pay: base[k] / 100,
    pct: r.points ? (r.points / points) * 100 : 0,
    perHour: r.hours && base[k] ? base[k] / 100 / r.hours : 0,
  }));
  return { total: total / 100, points, rows: out, leftover: 0 };
}

// The Tipping Act deadline: tips must be paid by the end of the month after the
// month the customer paid them.
export function payByDate(periodEndIso) {
  if (!periodEndIso) return null;
  const d = new Date(periodEndIso + "T12:00:00");
  const last = new Date(Date.UTC(d.getFullYear(), d.getMonth() + 2, 0));
  return last.toISOString().slice(0, 10);
}

// When a pay period crosses a month boundary, tips from the earlier month must
// still be paid by the end of the month after that earlier month.
export function payByDeadline(fromIso, toIso) {
  const date = payByDate(fromIso || toIso);
  const spansMonths = Boolean(fromIso && toIso && fromIso.slice(0, 7) !== toIso.slice(0, 7));
  return { date, spansMonths, laterDate: spansMonths ? payByDate(toIso) : null };
}

export const TRONC_CHECKS = [
  { id: "policy", text: "Where qualifying tips are paid or attributable at the place of business on more than an occasional and exceptional basis (ERA 1996, s.27I), a written tipping policy exists and every worker can read it" },
  { id: "all", text: "All qualifying tips, gratuities and service charges are passed on, with no deductions other than tax and National Insurance: employer-received tips (including under a payment arrangement with the employer), plus worker-received tips under employer control or significant influence over allocation, or linked to another controlled worker-received tip at the same place of business paid later in the same week or in the following week (direct unlinked worker tips without employer control or significant influence are excluded)" },
  { id: "fair", text: "The split of qualifying tips is fair, and the rules (hours, role weights, who's included) are written in the policy where a written policy is required" },
  { id: "time", text: "Qualifying tips are paid by the end of the month after the month the customer paid them" },
  { id: "records", text: "Records of qualifying tips received and paid out are kept for at least three years, and staff can ask to see them" },
  { id: "consult", text: "From 1 January 2027 (Great Britain, where a written tipping policy is required): consult the recognised independent trade union or authorised worker representatives — or affected workers if none — before the first policy and as part of each review; complete the first review within three years of when the original policy was first made available (e.g. 1 Oct 2024 → by 30 Sep 2027), then within three years of each previous review's completion; make an anonymised summary of views available to all workers at the place of business" },
];

export { r1 };
