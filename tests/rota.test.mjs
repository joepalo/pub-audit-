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

test("checkRota treats >48h single week as 17-week average check without claiming opt-out is required", () => {
  const longWeek = checkRota({
    staff: [
      {
        name: "Chef",
        ageBand: "adult",
        rate: 16,
        shifts: {
          Mon: "09:00-18:00",
          Tue: "09:00-18:00",
          Wed: "09:00-18:00",
          Thu: "09:00-18:00",
          Fri: "09:00-18:00",
          Sat: "09:00-18:00",
          Sun: "",
        },
      },
    ],
  });
  const flag = longWeek.flags.find((f) => f.rule.includes("17-week average"));
  assert.ok(flag, "48h flag uses 17-week average wording");
  assert.equal(flag.severity, "warn");
  assert.match(flag.detail, /17 weeks/);
  assert.match(flag.detail, /voluntary/i);
  assert.doesNotMatch(flag.detail, /requires a signed Working Time opt-out/i);

  const sevenDays = checkRota({
    staff: [
      {
        name: "Seven",
        ageBand: "adult",
        rate: 13,
        shifts: {
          Mon: "11:00-16:00",
          Tue: "11:00-16:00",
          Wed: "11:00-16:00",
          Thu: "11:00-16:00",
          Fri: "11:00-16:00",
          Sat: "11:00-16:00",
          Sun: "11:00-16:00",
        },
      },
    ],
  });
  const restFlag = sevenDays.flags.find((f) => f.rule.includes("Adult weekly rest"));
  assert.ok(restFlag);
  assert.match(restFlag.detail, /24-hour rest day/);
  assert.match(restFlag.detail, /14 days/);

  const youngBreach = checkRota({
    staff: [
      {
        name: "Sammy",
        ageBand: "u18",
        rate: 9.25,
        shifts: {
          Mon: "10:00-19:00",
          Tue: "10:00-19:00",
          Wed: "10:00-19:00",
          Thu: "10:00-19:00",
          Fri: "10:00-19:00",
          Sat: "16:00-23:00",
          Sun: "",
        },
      },
    ],
  });
  assert.ok(youngBreach.flags.some((f) => f.rule.includes("Under-18 daily max")));
  assert.ok(youngBreach.flags.some((f) => f.rule.includes("Under-18 weekly max")));
  assert.ok(youngBreach.flags.some((f) => f.rule.includes("Under-18 late shift")));
  assert.ok(youngBreach.flags.some((f) => f.rule.includes("Under-18 weekly rest")));
});

test("rest uses the start of the previous shift, even after 05:00", () => {
  const check = (Mon, Tue) => checkRota({ staff: [{ rate: 15, shifts: { Mon, Tue } }] });
  const rest = (result) => result.flags.find((flag) => flag.day === "Mon→Tue");
  for (const finish of ["04:59", "05:00", "05:01"]) {
    assert.ok(rest(check("22:00-" + finish, "10:00-14:00")), finish);
  }
  const result = check("22:00-05:00", "10:00-14:00");
  assert.match(rest(result).detail, /5\.0h rest/);
  assert.equal(result.totals.hours, 11);
  assert.equal(result.totals.grossPay, 165);
  assert.equal(result.totals.onCosts, 29.7);
  assert.equal(rest(check("22:00-05:00", "16:00-20:00")), undefined);
  assert.equal(rest(check("01:00-04:00", "09:00-14:00")), undefined);
});
