// Zero-setup Rota legal & cost checker for hospitality shifts.
// Pure functions — no browser APIs so every check is unit-tested in Node.

export const DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const SHIFT_PRESETS = [
  { label: "Off", value: "" },
  { label: "Open (10:00–16:00)", value: "10:00-16:00" },
  { label: "Day (11:00–18:00)", value: "11:00-18:00" },
  { label: "Evening (16:00–22:00)", value: "16:00-22:00" },
  { label: "Close (18:00–00:30)", value: "18:00-00:30" },
  { label: "Kitchen AM (09:30–16:00)", value: "09:30-16:00" },
  { label: "Kitchen PM (15:30–22:00)", value: "15:30-22:00" },
];

export function parseShiftText(raw) {
  const s = String(raw || "").trim();
  if (!s) return null;
  const m = s.match(/^(\d{1,2}):(\d{2})\s*[-–to]+\s*(\d{1,2}):(\d{2})$/i);
  if (!m) return { invalid: true, raw: s };
  const sh = Number(m[1]), sm = Number(m[2]), eh = Number(m[3]), em = Number(m[4]);
  if (sh > 23 || sm > 59 || eh > 23 || em > 59) return { invalid: true, raw: s };
  const pad = (n) => String(n).padStart(2, "0");
  return { start: `${pad(sh)}:${pad(sm)}`, end: `${pad(eh)}:${pad(em)}` };
}

function toMin(t) {
  const [h, m] = t.split(":").map(Number);
  return h * 60 + m;
}

export function shiftDuration(start, end) {
  let mins = toMin(end) - toMin(start);
  if (mins <= 0) mins += 24 * 60;
  return mins / 60;
}

export function overnightRest(prevEnd, nextStart, prevStart = null) {
  const end = toMin(prevEnd);
  // Keep the two-argument estimate for callers without a shift start.
  const crossesMidnight = prevStart == null ? end < 5 * 60 : end <= toMin(prevStart);
  return (toMin(nextStart) + (crossesMidnight ? 0 : 24 * 60) - end) / 60;
}

export function endsAfter(end, limit = "22:00") {
  const [h, m] = end.split(":").map(Number);
  const [lh, lm] = limit.split(":").map(Number);
  const adjustedH = h < 5 ? h + 24 : h;
  return adjustedH * 60 + m > lh * 60 + lm;
}

export function breakMinutesRequired(hours, ageBand = "adult") {
  if (ageBand === "u18") return hours > 4.5 ? 30 : 0;
  return hours > 6 ? 20 : 0;
}

export function hasTwoConsecutiveDaysOff(workedIndices) {
  for (let i = 0; i < 6; i++) {
    if (!workedIndices.has(i) && !workedIndices.has(i + 1)) return true;
  }
  return false;
}

export function checkRota({ staff = [], weeklySales = 0, targetLabourPct = 28, onCostPct = 18 } = {}) {
  const flags = [];
  const staffSummaries = [];
  let totalHours = 0;
  let totalGross = 0;

  for (const person of staff) {
    const name = String(person.name || "Unnamed").trim() || "Unnamed";
    const ageBand = person.ageBand === "u18" ? "u18" : "adult";
    const rate = Math.max(0, Number(person.rate) || 0);
    const minRestReq = ageBand === "u18" ? 12 : 11;
    const dayShifts = new Array(7).fill(null);
    const worked = new Set();
    let personHours = 0;
    let personBreaksNeeded = 0;

    DAYS.forEach((day, idx) => {
      const raw = person.shifts?.[day];
      const parsed = typeof raw === "string" ? parseShiftText(raw) : raw?.start && raw?.end ? raw : null;
      if (!parsed) return;
      if (parsed.invalid) {
        flags.push({
          severity: "warn",
          person: name,
          day,
          rule: "Shift format",
          detail: `Could not read "${parsed.raw}" on ${day}. Use HH:MM-HH:MM (e.g. 12:00-18:00).`,
          complianceQuery: null,
        });
        return;
      }
      const hrs = shiftDuration(parsed.start, parsed.end);
      const brk = breakMinutesRequired(hrs, ageBand);
      dayShifts[idx] = parsed;
      worked.add(idx);
      personHours += hrs;
      if (brk > 0) personBreaksNeeded++;

      if (ageBand === "u18") {
        if (hrs > 8) {
          flags.push({
            severity: "error",
            person: name,
            day,
            rule: "Under-18 daily max (8 hours)",
            detail: `${name} (${day}) is down for ${hrs.toFixed(1)}h; young workers are limited to 8 hours a day.`,
            complianceQuery: "Working hours and late shifts for staff under 18",
          });
        }
        if (endsAfter(parsed.end, "22:00")) {
          flags.push({
            severity: "error",
            person: name,
            day,
            rule: "Under-18 late shift (after 22:00)",
            detail: `${name} (${day}) finishes at ${parsed.end}; check Working Time night-work restrictions for under-18s (22:00/23:00–06:00).`,
            complianceQuery: "Can an under-18 staff member work a late closing shift or sell alcohol in a pub?",
          });
        }
      }
    });

    for (let i = 0; i < 6; i++) {
      const prev = dayShifts[i], next = dayShifts[i + 1];
      if (!prev || !next) continue;
      const rest = overnightRest(prev.end, next.start, prev.start);
      if (rest < minRestReq) {
        flags.push({
          severity: "error",
          person: name,
          day: `${DAYS[i]}→${DAYS[i + 1]}`,
          rule: `Overnight rest (<${minRestReq}h)`,
          detail: `${name} finishes ${DAYS[i]} at ${prev.end} and starts ${DAYS[i + 1]} at ${next.start} (${rest.toFixed(1)}h rest; standard ${minRestReq}h daily rest — check statutory compensatory rest if hospitality exception applies).`,
          complianceQuery: ageBand === "u18"
            ? "Working hours and late shifts for staff under 18"
            : "Daily and weekly rest breaks under Working Time Regulations",
        });
      }
    }

    if (ageBand === "u18") {
      if (personHours > 40) {
        flags.push({
          severity: "error",
          person: name,
          day: "Week",
          rule: "Under-18 weekly max (40 hours)",
          detail: `${name} has ${personHours.toFixed(1)}h this week; young workers are capped at 40 hours a week.`,
          complianceQuery: "Working hours and late shifts for staff under 18",
        });
      }
      if (worked.size > 0 && !hasTwoConsecutiveDaysOff(worked)) {
        flags.push({
          severity: "error",
          person: name,
          day: "Week",
          rule: "Under-18 weekly rest (2 consecutive days off)",
          detail: `${name} does not have 2 consecutive days off this week.`,
          complianceQuery: "Working hours and late shifts for staff under 18",
        });
      }
    } else {
      if (worked.size === 7) {
        flags.push({
          severity: "error",
          person: name,
          day: "Week",
          rule: "Adult weekly rest (7 days scheduled)",
          detail: `${name} is scheduled on all 7 days with no 24-hour rest day this week (adult workers normally need 24h off per 7 days, or 48h per 14 days).`,
          complianceQuery: "Daily and weekly rest breaks under Working Time Regulations",
        });
      }
      if (personHours > 48) {
        flags.push({
          severity: "warn",
          person: name,
          day: "Week",
          rule: "Over 48 hours this week (17-week average check)",
          detail: `${name} has ${personHours.toFixed(1)}h scheduled this week. The standard adult 48-hour limit is normally averaged over 17 weeks — check their 17-week average and whether a voluntary written opt-out applies.`,
          complianceQuery: "How many hours can adult staff work in a week?",
        });
      }
    }

    const personPay = personHours * rate;
    totalHours += personHours;
    totalGross += personPay;
    staffSummaries.push({
      name,
      ageBand,
      rate,
      hours: personHours,
      grossPay: personPay,
      daysWorked: worked.size,
      breaksNeededCount: personBreaksNeeded,
    });
  }

  const onCosts = totalGross * (Math.max(0, Number(onCostPct) || 0) / 100);
  const totalCost = totalGross + onCosts;
  const sales = Math.max(0, Number(weeklySales) || 0);
  const grossPct = sales > 0 ? (totalGross / sales) * 100 : null;
  const totalPct = sales > 0 ? (totalCost / sales) * 100 : null;

  return {
    staffSummaries,
    flags: flags.sort((a, b) => (a.severity === "error" ? 0 : 1) - (b.severity === "error" ? 0 : 1)),
    errorCount: flags.filter((f) => f.severity === "error").length,
    warnCount: flags.filter((f) => f.severity === "warn").length,
    totals: {
      hours: totalHours,
      grossPay: totalGross,
      onCosts,
      totalCost,
      weeklySales: sales,
      targetLabourPct: Number(targetLabourPct) || 0,
      grossPct,
      totalPct,
    },
  };
}

export function sampleRota() {
  return {
    weeklySales: 9500,
    targetLabourPct: 28,
    onCostPct: 18,
    staff: [
      {
        id: "r1",
        name: "Sam (Supervisor)",
        ageBand: "adult",
        rate: 14.5,
        shifts: { Mon: "11:00-18:00", Tue: "11:00-18:00", Wed: "", Thu: "16:00-23:00", Fri: "18:00-00:30", Sat: "10:00-17:00", Sun: "" },
      },
      {
        id: "r2",
        name: "Priya (Bar & Floor)",
        ageBand: "adult",
        rate: 12.85,
        shifts: { Mon: "", Tue: "16:00-22:30", Wed: "16:00-22:30", Thu: "", Fri: "17:00-00:30", Sat: "17:00-00:30", Sun: "12:00-20:00" },
      },
      {
        id: "r3",
        name: "Tom (Under-18)",
        ageBand: "u18",
        rate: 9.25,
        shifts: { Mon: "", Tue: "", Wed: "", Thu: "", Fri: "17:00-23:00", Sat: "12:00-19:00", Sun: "12:00-18:00" },
      },
      {
        id: "r4",
        name: "Marco (Head Chef)",
        ageBand: "adult",
        rate: 16.0,
        shifts: { Mon: "09:30-16:00", Tue: "", Wed: "09:30-17:30", Thu: "14:00-22:00", Fri: "12:00-22:00", Sat: "11:00-22:00", Sun: "09:30-18:00" },
      },
      {
        id: "r5",
        name: "Dev (Kitchen)",
        ageBand: "adult",
        rate: 13.5,
        shifts: { Mon: "14:00-21:30", Tue: "10:00-18:00", Wed: "", Thu: "", Fri: "15:00-22:00", Sat: "12:00-21:30", Sun: "11:00-18:00" },
      },
    ],
  };
}
