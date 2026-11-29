import test from "node:test";
import assert from "node:assert/strict";
import { CARDS, newRecord, cardSummary, cardById } from "../js/cards.js";

test("six cards, each with items and unique ids", () => {
  assert.equal(CARDS.length, 6);
  assert.equal(new Set(CARDS.map((c) => c.id)).size, 6);
  for (const c of CARDS) assert.ok(c.items.length >= 8 && c.title && c.intro, c.id);
});

test("briefing record has a team sheet; recovery has incident fields", () => {
  const b = newRecord("briefing", { date: "2026-11-30", uid: "x" });
  assert.equal(b.team.length, 6); assert.equal(b.upsell, "");
  const r = newRecord("recovery", { date: "2026-11-30", uid: "y" });
  assert.equal(r.what, ""); assert.equal(r.team, undefined);
});

test("summary counts done, not done, N/A and open fixes", () => {
  const r = newRecord("close", { date: "2026-11-30", uid: "z" });
  const n = cardById("close").items.length;
  r.checks = { 0: "done", 1: "no", 2: "na", 3: "no" };
  r.actions = { 3: { fix: "Book engineer", closed: true } };
  const s = cardSummary(r);
  assert.equal(s.done, 1); assert.equal(s.na, 1);
  assert.deepEqual(s.notDone, [1, 3]); assert.deepEqual(s.open, [1]);
  assert.equal(s.total, n); assert.equal(s.complete, false);
});
