import { test } from "node:test";
import assert from "node:assert/strict";
import { sections } from "../js/questions.js";
import { scoreAudit, scoreSection, questionsFor, buildActions, priorityFor } from "../js/scoring.js";

const all = sections.flatMap((s) => s.questions);

test("question bank: ids are unique and every field is filled", () => {
  const ids = new Set();
  for (const q of all) {
    assert.ok(!ids.has(q.id), `duplicate id ${q.id}`);
    ids.add(q.id);
    for (const k of ["q", "kind", "ref", "nation", "guide", "action"]) assert.ok(q[k], `${q.id} missing ${k}`);
    assert.ok(["law", "gp"].includes(q.kind), q.id);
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

test("actions: created from No and Partly, prioritised by risk, edits kept", () => {
  const answers = { "kit-01": { answer: "no", note: "Fridge 2 at 11°C" }, "lic-07": { answer: "partial" }, "exp-01": { answer: "no" }, "bar-01": { answer: "yes" } };
  const acts = buildActions(sections, answers, "W", "2027-01-10");
  assert.deepEqual(acts.map((a) => a.qid), ["kit-01", "lic-07", "exp-01"]);
  assert.equal(acts[0].priority, "now");
  assert.equal(acts[0].due, "2027-01-10");
  assert.equal(acts[0].notes, "Fridge 2 at 11°C");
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
