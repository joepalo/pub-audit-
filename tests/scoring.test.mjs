import { test } from "node:test";
import assert from "node:assert/strict";
import { sections } from "../js/questions.js";
import { scoreAudit, scoreSection, questionsFor, buildActions, priorityFor, actionSummary } from "../js/scoring.js";

const all = sections.flatMap((s) => s.questions);

test("question bank: ids are unique and every field is filled", () => {
  const ids = new Set();
  for (const q of all) {
    assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
    ids.add(q.id);
    for (const k of ["q", "kind", "ref", "nation", "guide", "action"]) assert.ok(q[k], `${q.id} missing ${k}`);
    assert.ok(["law", "gp", "std"].includes(q.kind), q.id);
    assert.ok(["EW", "E", "W"].includes(q.nation), q.id);
    assert.equal(typeof q.critical, "boolean", q.id);
    if (q.critical) assert.equal(q.kind, "law", `${q.id}: critical items should be legal requirements`);
  }
  assert.ok(all.length >= 90, `expected a full audit, got ${all.length}`);
});

test("nation filter: Wales sees Welsh items, England sees English ones", () => {
  const w = sections.flatMap((s) => questionsFor(s, "W")).map((q) => q.id);
  const e = sections.flatMap((s) => questionsFor(s, "E")).map((q) => q.id);
  assert.ok(w.includes("out-05") && !e.includes("out-05"), "FHRS display is Wales only");
  assert.ok(w.includes("bar-08") && !e.includes("bar-08"), "minimum unit price is Wales only");
  assert.ok(e.includes("sec-05") && !w.includes("sec-05"), "Simpler Recycling is England only");
});

test("scores: yes=2, partly=1, no=0, N/A excluded", () => {
  const sec = sections.find((s) => s.id === "bar");
  const answers = { "bar-01": { answer: "yes" }, "bar-02": { answer: "partial" }, "bar-03": { answer: "no" }, "bar-04": { answer: "na" } };
  const r = scoreSection(sec, answers, "E");
  assert.equal(r.got, 3);
  assert.equal(r.max, 6);
  assert.equal(r.pct, 50);
  assert.equal(r.answered, 4);
});

test("a critical No overrides an otherwise excellent score", () => {
  const answers = {};
  for (const q of all) answers[q.id] = { answer: "yes" };
  assert.equal(scoreAudit(sections, answers, "W").rating.key, "excellent");
  answers["fir-02"] = { answer: "no" };
  const r = scoreAudit(sections, answers, "W");
  assert.ok(r.pct >= 90);
  assert.equal(r.rating.key, "critical");
  assert.deepEqual(r.criticalFails.map((q) => q.id), ["fir-02"]);
});

test("bands", () => {
  const ids = sections.flatMap((s) => questionsFor(s, "E")).map((q) => q.id);
  const mk = (n) => Object.fromEntries(ids.map((id, i) => [id, { answer: i < n ? "yes" : "partial" }]));
  // all partial = 50% -> poor (no critical "no")
  assert.equal(scoreAudit(sections, mk(0), "E").rating.key, "poor");
  assert.equal(scoreAudit(sections, mk(ids.length), "E").rating.key, "excellent");
});

test("score bands include their lower limit", () => {
  // 50 checks give 100 possible points. Each Yes instead of Partly adds one.
  const questions = Array.from({ length: 50 }, (_, i) => ({ id: "q" + i, nation: "EW" }));
  for (const [pct, key] of [[59, "poor"], [60, "improve"], [74, "improve"], [75, "good"], [89, "good"], [90, "excellent"]]) {
    const answers = Object.fromEntries(questions.map(({ id }, i) => [id, { answer: i < pct - 50 ? "yes" : "partial" }]));
    const score = scoreAudit([{ questions }], answers, "E");
    assert.equal(score.pct, pct);
    assert.equal(score.rating.key, key, pct + "%");
  }
});

test("only unfinished actions due before today are overdue", () => {
  const actions = [
    { status: "in-progress", due: "2027-01-09" },
    { status: "done", due: "2027-01-09" },
    { status: "open", due: "2027-01-10" },
    { status: "open", due: "2027-01-11" },
    { status: "open", due: "" },
  ];
  assert.deepEqual(actionSummary(actions, "2027-01-10"), { total: 5, done: 1, open: 4, overdue: 1 });
  assert.equal(actionSummary(actions, "2027-01-11").overdue, 2);
});

test("actions: created from No and Partly, prioritised by risk, edits kept", () => {
  const answers = { "kit-01": { answer: "no", note: "Fridge 2 at 11°C" }, "lic-07": { answer: "partial" }, "exp-01": { answer: "no" }, "bar-01": { answer: "yes" } };
  const acts = buildActions(sections, answers, "W", "2027-01-10");
  assert.deepEqual(acts.map((a) => a.qid), ["kit-01", "lic-07", "exp-01"]);
  assert.equal(acts[0].priority, "now");
  assert.equal(acts[0].due, "2027-01-10");
  assert.equal(acts[0].finding, "Fridge 2 at 11°C");
  assert.equal(acts[0].initialFinding, "Fridge 2 at 11°C");
  assert.equal(acts[0].notes, "");
  assert.equal(acts[1].due, "2027-01-17");
  assert.equal(acts[2].due, "2027-02-09");
  acts[1].owner = "Sam";
  acts[1].status = "done";
  const custom = { id: "act-x", section: "Added by auditor", action: "Repaint sign", priority: "custom", due: "2027-03-01", status: "open" };
  const again = buildActions(sections, answers, "W", "2027-01-10", [...acts, custom]);
  assert.equal(again.find((a) => a.qid === "lic-07").owner, "Sam");
  assert.equal(again.find((a) => a.qid === "lic-07").status, "done");
  assert.ok(again.some((a) => a.id === "act-x"), "custom actions survive");
  // fixing an item removes its action
  answers["exp-01"] = { answer: "yes" };
  assert.ok(!buildActions(sections, answers, "W", "2027-01-10", again).some((a) => a.qid === "exp-01"));
});

test("priority rules", () => {
  const crit = all.find((q) => q.critical);
  const law = all.find((q) => q.kind === "law" && !q.critical);
  const gp = all.find((q) => q.kind === "gp");
  assert.equal(priorityFor(crit, "no").key, "now");
  assert.equal(priorityFor(crit, "partial").key, "week");
  assert.equal(priorityFor(law, "no").key, "week");
  assert.equal(priorityFor(gp, "no").key, "month");
});

import { AUDIT_TYPES, scopeFor, scopedSections, scopeLabel } from "../js/scoring.js";

test("audit types: every preset points at real sections", () => {
  const ids = new Set(sections.map((s) => s.id));
  for (const t of AUDIT_TYPES) for (const id of t.sections || []) assert.ok(ids.has(id), `${t.id} → ${id}`);
});

test("scope: food safety covers only the food sections", () => {
  const secs = scopedSections(sections, scopeFor("food"), "W");
  assert.deepEqual(secs.map((s) => s.id), ["fsm", "kitchen", "allergens"]);
});

test("scope: legal only drops good practice and empty sections", () => {
  const secs = scopedSections(sections, scopeFor("legal"), "E");
  const qs = secs.flatMap((s) => questionsFor(s, "E"));
  assert.ok(qs.length > 40 && qs.every((q) => q.kind === "law"));
  assert.ok(secs.every((s) => questionsFor(s, "E").length > 0));
  assert.ok(!secs.some((s) => s.id === "experience"), "guest experience has no legal checks");
});

test("scope: no scope saved means the full audit (older audits)", () => {
  const core = sections.filter((s) => !s.optional);
  assert.equal(scopedSections(sections, undefined, "W").length, core.length);
  assert.equal(scopeLabel(undefined), "Full site");
});

test("scope: letting rooms are left out unless chosen", () => {
  const has = (sc) => scopedSections(sections, sc, "E").some((s) => s.id === "rooms");
  assert.equal(has(scopeFor("full")), false);
  assert.equal(has(scopeFor("fullrooms")), true);
  assert.equal(has(scopeFor("rooms")), true);
  assert.equal(scopedSections(sections, scopeFor("rooms"), "E").length, 1);
  assert.equal(has({ type: "custom", sections: ["rooms", "bar"], lawOnly: false }), true);
  assert.equal(has(scopeFor("legal")), false);
});

test("scope: scoring and actions only count what's included", () => {
  const answers = { "lic-01": { answer: "no" }, "fsm-01": { answer: "yes" } };
  const food = scopedSections(sections, scopeFor("food"), "W");
  const s = scoreAudit(food, answers, "W");
  assert.equal(s.criticalFails.length, 0, "licensing critical fail is outside a food audit");
  assert.equal(buildActions(food, answers, "W", "2026-11-29").length, 0);
  assert.equal(scopeLabel({ type: "food", sections: ["fsm", "kitchen", "allergens"], lawOnly: true }), "Food safety · legal checks only");
  assert.equal(scopeLabel({ type: "custom", sections: ["bar", "cellar"], lawOnly: false }), "2 chosen sections");
});

import { compareAudits, findPrevious, siteKey, complianceUrlFor } from "../js/scoring.js";

test("compliance deep-link: builds nation-specific Compliance URL safely", () => {
  const w = complianceUrlFor({ q: "Allergens for loose food?", nation: "W" });
  const wu = new URL(w);
  assert.equal(wu.origin, "https://compliance.cellardoorhospitality.co.uk");
  assert.equal(wu.searchParams.get("nation"), "wales");
  assert.equal(wu.searchParams.get("q"), "Allergens for loose food?");

  const e = complianceUrlFor({ q: "x".repeat(300), nation: "E" });
  const eu = new URL(e);
  assert.equal(eu.searchParams.get("nation"), "england");
  assert.equal(eu.searchParams.get("q").length, 200);
});

test("compare: fixed, repeat and new issues, and the score change", () => {
  const secs = scopedSections(sections, scopeFor("food"), "E");
  const prev = { answers: { "fsm-03": { answer: "no" }, "kit-06": { answer: "partial" }, "kit-08": { answer: "yes" }, "fsm-04": { answer: "yes" } } };
  const cur = { answers: { "fsm-03": { answer: "yes" }, "kit-06": { answer: "partial" }, "kit-08": { answer: "no" }, "fsm-04": { answer: "yes" } } };
  const c = compareAudits(secs, cur, prev, "E");
  assert.deepEqual(c.fixed.map((x) => x.q.id), ["fsm-03"]);
  assert.deepEqual(c.repeat.map((x) => x.q.id), ["kit-06"]);
  assert.deepEqual(c.newIssues.map((x) => x.q.id), ["kit-08"]);
  assert.equal(c.prevPct, 63); // 5 of 8 points
  assert.equal(c.pct, 63);
  assert.equal(c.delta, 0);
  assert.equal(c.bySection.fsm.delta, 50); // 2/4 → 4/4
});

test("previous audit: same site, earlier, overlapping checks", () => {
  const secs = scopedSections(sections, scopeFor("food"), "E");
  const cur = { id: "c", site: "The Fox  & Lantern ", date: "2026-11-29", nation: "E", answers: {} };
  const audits = [
    cur,
    { id: "a", site: "the fox & lantern", date: "2026-10-01", answers: { "fsm-01": { answer: "yes" } } },
    { id: "b", site: "The Fox & Lantern", date: "2026-11-01", answers: { "fsm-01": { answer: "no" } } },
    { id: "d", site: "The Fox & Lantern", date: "2026-11-10", answers: { "lic-01": { answer: "yes" } } }, // licensing only: no overlap
    { id: "e", site: "The Fox & Lantern", date: "2026-12-01", answers: { "fsm-01": { answer: "yes" } } }, // later
    { id: "f", site: "Another Pub", date: "2026-11-20", answers: { "fsm-01": { answer: "yes" } } },
  ];
  assert.equal(siteKey(" The  Fox "), "the fox");
  assert.equal(findPrevious(audits, cur, secs).id, "b");
});

test("actions: Partly then No on a critical check escalates to Immediately", () => {
  const secs = sections;
  const date = "2026-11-29";
  const q = secs.flatMap((s) => s.questions).find((x) => x.critical);
  let acts = buildActions(secs, { [q.id]: { answer: "partial" } }, "E", date);
  const first = acts.find((x) => x.qid === q.id);
  assert.equal(first.priority, "week");
  acts = buildActions(secs, { [q.id]: { answer: "no" } }, "E", date, acts);
  const now = acts.find((x) => x.qid === q.id);
  assert.equal(now.priority, "now");
  assert.equal(now.due, date, "deadline moves to the audit date");
  assert.equal(now.id, first.id, "same action, edits kept");
});

test("actions: escalation keeps an earlier deadline the auditor set, and edits", () => {
  const q = sections.flatMap((s) => s.questions).find((x) => x.critical);
  let acts = buildActions(sections, { [q.id]: { answer: "partial" } }, "E", "2026-11-29");
  acts[0].owner = "Sam"; acts[0].action = "Clear the exit"; acts[0].due = "2026-11-28";
  acts = buildActions(sections, { [q.id]: { answer: "no" } }, "E", "2026-11-29", acts);
  assert.equal(acts[0].priority, "now"); assert.equal(acts[0].due, "2026-11-28");
  assert.equal(acts[0].owner, "Sam"); assert.equal(acts[0].action, "Clear the exit");
});

test("actions: a less serious answer never loosens the deadline", () => {
  const q = sections.flatMap((s) => s.questions).find((x) => x.critical);
  let acts = buildActions(sections, { [q.id]: { answer: "no" } }, "E", "2026-11-29");
  acts = buildActions(sections, { [q.id]: { answer: "partial" } }, "E", "2026-11-29", acts);
  assert.equal(acts[0].priority, "now"); assert.equal(acts[0].due, "2026-11-29");
});

test("scope: quick check is the killer questions plus every critical item", () => {
  const secs = scopedSections(sections, scopeFor("quick"), "E");
  const qs = secs.flatMap((s) => questionsFor(s, "E"));
  const crit = sections.filter((s) => !s.optional).flatMap((s) => questionsFor(s, "E")).filter((q) => q.critical);
  assert.ok(crit.every((c) => qs.some((q) => q.id === c.id)), "all critical items included");
  assert.ok(qs.every((q) => q.quick || q.critical));
  assert.ok(qs.length >= 25 && qs.length <= 45, `quick check size ${qs.length}`);
});

test("actions: changing check finding updates action finding live, keeps action notes/edits and distinct snapshot", () => {
  const answers = { "fir-02": { answer: "no", note: "Rear exit blocked by empty kegs" } };
  let acts = buildActions(sections, answers, "E", "2026-12-10");
  assert.equal(acts[0].finding, "Rear exit blocked by empty kegs");
  assert.equal(acts[0].initialFinding, "Rear exit blocked by empty kegs");
  assert.equal(acts[0].notes, "");

  acts[0].owner = "Sam Carter";
  acts[0].due = "2026-12-14";
  acts[0].status = "in-progress";
  acts[0].notes = "Cellar team clearing route at 15:00";
  acts[0].notesEdited = true;

  answers["fir-02"].note = "Side exit blocked by empty kegs";
  acts = buildActions(sections, answers, "E", "2026-12-10", acts);
  assert.equal(acts[0].finding, "Side exit blocked by empty kegs");
  assert.equal(acts[0].initialFinding, "Rear exit blocked by empty kegs");
  assert.equal(acts[0].owner, "Sam Carter");
  assert.equal(acts[0].due, "2026-12-14");
  assert.equal(acts[0].status, "in-progress");
  assert.equal(acts[0].notes, "Cellar team clearing route at 15:00");
  assert.equal(acts[0].notesEdited, true);
  assert.equal(acts[0].legacyNotesSnapshot, undefined);
});

test("actions: legacy saved audits upgrade cleanly when unchanged and flag earlier snapshot when drifted", () => {
  const matchingLegacy = {
    id: "act-fir-02", qid: "fir-02", section: "Fire safety",
    issue: "Check", answer: "no", kind: "law", critical: true,
    priority: "now", priorityLabel: "Immediately", action: "Clear exit",
    owner: "Alex", due: "2026-12-10", status: "open",
    notes: "Rear exit obstructed",
  };
  const cleanUpgrade = buildActions(sections, { "fir-02": { answer: "no", note: "Rear exit obstructed" } }, "E", "2026-12-10", [matchingLegacy]);
  assert.equal(cleanUpgrade[0].finding, "Rear exit obstructed");
  assert.equal(cleanUpgrade[0].initialFinding, "Rear exit obstructed");
  assert.equal(cleanUpgrade[0].notes, "");
  assert.equal(cleanUpgrade[0].legacyNotesSnapshot, undefined);

  const driftedLegacy = { ...matchingLegacy, notes: "Rear exit obstructed" };
  const flagged = buildActions(sections, { "fir-02": { answer: "no", note: "Side exit obstructed" } }, "E", "2026-12-10", [driftedLegacy]);
  assert.equal(flagged[0].finding, "Side exit obstructed");
  assert.equal(flagged[0].notes, "Rear exit obstructed");
  assert.equal(flagged[0].legacyNotesSnapshot, true);
  assert.equal(flagged[0].owner, "Alex");
});

test("scope: Good Pub Standards are pub standards, and legal-only leaves them out", () => {
  const g = scopedSections(sections, scopeFor("guest"), "E").flatMap((s) => s.questions);
  assert.ok(g.length >= 30 && g.every((q) => q.kind === "std"));
  const legal = scopedSections(sections, scopeFor("legal"), "E").flatMap((s) => s.questions);
  assert.ok(!legal.some((q) => q.kind === "std"));
  assert.equal(priorityFor(g[0], "no").key, "month");
});
