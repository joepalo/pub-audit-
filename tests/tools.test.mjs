import test from "node:test";
import assert from "node:assert/strict";
import { gp, priceForTarget, drinkGp, servesPerContainer, splitTronc, payByDate, payByDeadline, DEFAULT_ROLES } from "../js/tools.js";

const near = (a, b, d = 0.01) => assert.ok(Math.abs(a - b) <= d, `${a} ≈ ${b}`);

test("gp: £4 cost, £15 menu price at 20% VAT", () => {
  const r = gp({ cost: 4, price: 15 });
  near(r.net, 12.5); near(r.cash, 8.5); near(r.pct, 68);
});

test("gp: target price rounds up to the next 5p and never undershoots", () => {
  const r = priceForTarget({ cost: 4, target: 70 });
  near(r.exact, 16.0); assert.equal(r.menu, 16);
  const r2 = priceForTarget({ cost: 3.37, target: 68 });
  assert.ok(gp({ cost: 3.37, price: r2.menu }).pct >= 68);
  assert.equal(Math.round(r2.menu * 100) % 5, 0);
  assert.equal(priceForTarget({ cost: 4, target: 100 }), null);
});

test("drinks: an 11 gallon keg is 88 pints", () => {
  near(servesPerContainer({ kind: "draught", size: 11, unit: "gal", serve: 1 }), 88);
  near(servesPerContainer({ kind: "draught", size: 50, unit: "l", serve: 1 }), 87.99);
  near(servesPerContainer({ kind: "spirit", size: 700, serve: 25 }), 28);
});

test("drinks: cost per pint with wastage, and GP", () => {
  const r = drinkGp({ kind: "draught", containerCost: 132, size: 11, unit: "gal", serve: 1, wastage: 5, price: 5.2 });
  near(r.costPerServe, 132 / (88 * 0.95));
  near(r.pct, ((5.2 / 1.2 - r.costPerServe) / (5.2 / 1.2)) * 100);
});

const people = [
  { name: "Amy", role: "bar", hours: 30 },
  { name: "Ben", role: "kitchen", hours: 20 },
  { name: "Cal", role: "super", hours: 25 },
  { name: "Dee", role: "manager", hours: 40 },
];

test("tronc: payouts add up to the pot exactly, to the penny", () => {
  for (const pot of [100, 333.33, 1234.57, 0.07]) {
    const r = splitTronc({ pot, people, roles: DEFAULT_ROLES });
    const sum = Math.round(r.rows.reduce((t, x) => t + x.pay * 100, 0));
    assert.equal(sum, Math.round(pot * 100), `pot ${pot}`);
  }
});

test("tronc: excluded roles get nothing, weights apply", () => {
  const r = splitTronc({ pot: 800, people, roles: DEFAULT_ROLES });
  assert.equal(r.rows[3].pay, 0, "manager excluded by role rule");
  // points: 30 + 20 + 25*1.2 = 80 → £10 a point
  assert.equal(r.rows[0].pay, 300); assert.equal(r.rows[1].pay, 200); assert.equal(r.rows[2].pay, 300);
});

test("tronc: hours-only ignores weights; per-person exclusion works", () => {
  const r = splitTronc({ pot: 750, people: people.map((p, i) => (i === 1 ? { ...p, included: false } : p)), roles: DEFAULT_ROLES, method: "hours" });
  assert.equal(r.rows[1].pay, 0);
  assert.equal(r.rows[0].pay, 409.09); assert.equal(r.rows[2].pay, 340.91);
});

test("tronc: nothing to split gives zeros, not errors", () => {
  const r = splitTronc({ pot: 100, people: [], roles: DEFAULT_ROLES });
  assert.equal(r.rows.length, 0);
});

test("tronc: pay-by date is the end of the following month", () => {
  assert.equal(payByDate("2026-11-29"), "2026-12-31");
  assert.equal(payByDate("2027-01-31"), "2027-02-28");
  assert.equal(payByDate("2026-12-07"), "2027-01-31");
});

test("tronc: cross-month period uses earliest month deadline and flags span", () => {
  assert.deepEqual(payByDeadline("2026-09-28", "2026-10-04"), {
    date: "2026-10-31",
    spansMonths: true,
    laterDate: "2026-11-30",
  });
  assert.deepEqual(payByDeadline("2026-10-05", "2026-10-11"), {
    date: "2026-11-30",
    spansMonths: false,
    laterDate: null,
  });
});
