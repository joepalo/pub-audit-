import { test } from "node:test";
import assert from "node:assert/strict";
import { shiftDuration, overnightRest, endsAfter, breakMinutesRequired, checkRota, sampleRota } from "../js/rota.js";

test("rota shiftDuration and overnightRest handle closing shifts past midnight", () => {
  assert.equal(shiftDuration("18:00", "00:30"), 6.5);
  assert.equal(overnightRest("00:30", "10:00"), 9.5);
  assert.equal(overnightRest("22:00", "10:30"), 12.5);
  assert.equal(endsAfter("00:30", "22:00"), true);
  assert.equal(endsAfter("21:45", "22:00"), false);
  assert.equal(breakMinutesRequired(6.5, "adult"), 20);
  assert.equal(breakMinutesRequired(5, "u18"), 30);
});

test("checkRota flags overnight rest breaches, under-18 late finishes, and computes cost accurately", () => {
  const sample = sampleRota();
  const res = checkRota(sample);
  assert.ok(res.errorCount >= 2, "Sample catches both short rest and under-18 late close");
  assert.ok(res.flags.some((f) => f.rule.includes("Overnight rest") && f.person.startsWith("Sam")));
  assert.ok(res.flags.some((f) => f.rule.includes("Under-18 late shift") && f.person.startsWith("Tom")));
  assert.ok(res.totals.hours > 100);
  assert.ok(res.totals.totalCost > res.totals.grossPay);

  const clean = checkRota({
    weeklySales: 4000,
    onCostPct: 18,
    staff: [
      { name: "Alex", ageBand: "u18", rate: 9.0, shifts: { Fri: "16:00-21:30", Sat: "11:00-18:00" } },
    ],
  });
  assert.equal(clean.errorCount, 0);
  assert.equal(clean.totals.hours, 12.5);
});
