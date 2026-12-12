// Scoring and action plan logic. Pure functions, no browser APIs, so they can be tested.

export const ANSWER_POINTS = { yes: 2, partial: 1, no: 0 };

export const BANDS = [
  { min: 90, key: "excellent", label: "Excellent" },
  { min: 75, key: "good", label: "Good" },
  { min: 60, key: "improve", label: "Needs improvement" },
  { min: 0, key: "poor", label: "Poor" },
];

// Questions that apply to the audit's nation ("E" or "W").
export function questionsFor(section, nation) {
  return section.questions.filter((q) => q.nation === "EW" || q.nation === nation);
}

export function scoreSection(section, answers, nation) {
  let got = 0, max = 0, answered = 0, total = 0;
  const criticalFails = [];
  for (const q of questionsFor(section, nation)) {
    total++;
    const a = answers[q.id]?.answer;
    if (!a) continue;
    answered++;
    if (a === "na") continue;
    got += ANSWER_POINTS[a];
    max += 2;
    if (q.critical && a === "no") criticalFails.push(q);
  }
  return { got, max, pct: max ? Math.round((got / max) * 100) : null, answered, total, criticalFails };
}

export function scoreAudit(sections, answers, nation) {
  const bySection = sections.map((s) => ({ id: s.id, title: s.title, area: s.area, ...scoreSection(s, answers, nation) }));
  const got = bySection.reduce((a, s) => a + s.got, 0);
  const max = bySection.reduce((a, s) => a + s.max, 0);
  const answered = bySection.reduce((a, s) => a + s.answered, 0);
  const total = bySection.reduce((a, s) => a + s.total, 0);
  const criticalFails = bySection.flatMap((s) => s.criticalFails);
  const pct = max ? Math.round((got / max) * 100) : null;
  const band = pct === null ? null : BANDS.find((b) => pct >= b.min);
  // A failed critical item overrides the score: the pub isn't "Good" with a blocked fire exit.
  const rating = criticalFails.length
    ? { key: "critical", label: `Critical issue${criticalFails.length > 1 ? "s" : ""}: fix now` }
    : band;
  const byArea = {};
  for (const s of bySection) {
    const a = (byArea[s.area] ||= { got: 0, max: 0 });
    a.got += s.got;
    a.max += s.max;
  }
  for (const a of Object.values(byArea)) a.pct = a.max ? Math.round((a.got / a.max) * 100) : null;
  return { pct, rating, bySection, byArea, criticalFails, answered, total, complete: answered === total };
}

// Default deadline in days, by how serious the item is.
export function priorityFor(q, answer) {
  if (q.critical && answer === "no") return { key: "now", label: "Immediately", days: 0 };
  if (q.critical || q.kind === "law") return { key: "week", label: "Within 7 days", days: 7 };
  return { key: "month", label: "Within 30 days", days: 30 };
}

const PRIORITY_ORDER = { now: 0, week: 1, month: 2, custom: 3 };

function addDays(isoDate, days) {
  const d = new Date(isoDate + "T12:00:00");
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

// Build the action plan from No and Partial answers, keeping any edits the
// auditor has already made (owner, due date, status, wording).
export function buildActions(sections, answers, nation, auditDate, existing = []) {
  const keep = new Map(existing.filter((a) => a.qid).map((a) => [a.qid, a]));
  const custom = existing.filter((a) => !a.qid);
  const actions = [];
  for (const s of sections) {
    for (const q of questionsFor(s, nation)) {
      const a = answers[q.id]?.answer;
      if (a !== "no" && a !== "partial") continue;
      const p = priorityFor(q, a);
      const prev = keep.get(q.id);
      const currentFinding = answers[q.id]?.note || "";
      const isLegacy = !!prev && prev.finding === undefined && prev.notesEdited === undefined;
      let initialFinding, notes, notesEdited, legacyNotesSnapshot;
      if (!prev) {
        initialFinding = currentFinding;
        notes = "";
        notesEdited = false;
        legacyNotesSnapshot = false;
      } else if (isLegacy) {
        if (!prev.notes || prev.notes === currentFinding) {
          initialFinding = prev.notes || currentFinding;
          notes = "";
          notesEdited = false;
          legacyNotesSnapshot = false;
        } else {
          initialFinding = prev.initialFinding || "";
          notes = prev.notes;
          notesEdited = false;
          legacyNotesSnapshot = true;
        }
      } else {
        initialFinding = prev.initialFinding || (!prev.finding && currentFinding ? currentFinding : "");
        notes = prev.notes || "";
        notesEdited = !!prev.notesEdited;
        legacyNotesSnapshot = !!prev.legacyNotesSnapshot && !notesEdited && !!notes && notes !== currentFinding;
      }
      // If the answer has become more serious (Partly to No on a critical check),
      // the action is escalated: the more urgent priority wins, and the deadline
      // moves forward unless the auditor had already set an earlier one.
      const escalate = prev && (PRIORITY_ORDER[p.key] ?? 9) < (PRIORITY_ORDER[prev.priority] ?? 9);
      const defaultDue = addDays(auditDate, p.days);
      const due = !prev ? defaultDue : escalate ? (prev.due && prev.due < defaultDue ? prev.due : defaultDue) : prev.due ?? defaultDue;
      actions.push({
        id: prev?.id || `act-${q.id}`,
        qid: q.id,
        section: s.title,
        issue: q.q,
        answer: a,
        kind: q.kind,
        critical: q.critical,
        priority: escalate ? p.key : prev?.priority || p.key,
        priorityLabel: p.label,
        action: prev?.action ?? q.action,
        owner: prev?.owner ?? "",
        due,
        status: prev?.status ?? "open",
        finding: currentFinding,
        initialFinding,
        notes,
        notesEdited,
        ...(legacyNotesSnapshot ? { legacyNotesSnapshot: true } : {}),
      });
    }
  }
  actions.push(...custom);
  actions.sort((x, y) => (PRIORITY_ORDER[x.priority] ?? 9) - (PRIORITY_ORDER[y.priority] ?? 9) || String(x.due).localeCompare(String(y.due)));
  return actions;
}

export function actionSummary(actions, today = new Date().toISOString().slice(0, 10)) {
  const open = actions.filter((a) => a.status !== "done");
  return {
    total: actions.length,
    done: actions.length - open.length,
    open: open.length,
    overdue: open.filter((a) => a.due && a.due < today).length,
  };
}

// ───────────── Audit types (scope) ─────────────
// An audit can cover the whole site or just part of it. The scope is saved on
// the audit as { type, sections: [ids] | null, lawOnly }. null means every section.
export const AUDIT_TYPES = [
  { id: "full", label: "Full site", desc: "Every section: front and back of house, plus Good Pub Standards", sections: null },
  { id: "fullrooms", label: "Full site with letting rooms", desc: "Every section, plus fire safety and security for rooms to let", sections: null, extras: ["rooms"] },
  { id: "quick", label: "Quick check", desc: "The killer questions: about 35 checks that most often go wrong, plus every critical item. Around 15 minutes", sections: null, quick: true },
  { id: "foh", label: "Front of house", desc: "Outside, licensing, bar, age checks and customer areas", sections: ["outside", "licensing", "bar", "responsible", "customer"] },
  { id: "boh", label: "Back of house", desc: "Food safety, kitchen, allergens, cellar, safety, fire, people, security", sections: ["fsm", "kitchen", "allergens", "cellar", "hs", "fire", "services", "people", "security"] },
  { id: "food", label: "Food safety", desc: "Food safety management, kitchen hygiene and allergens", sections: ["fsm", "kitchen", "allergens"] },
  { id: "licensing", label: "Licensing and alcohol", desc: "Licence and displays, measures and pricing, age checks", sections: ["licensing", "bar", "responsible"] },
  { id: "safety", label: "Health, safety and fire", desc: "Health and safety, fire, gas and electrics", sections: ["hs", "fire", "services"] },
  { id: "people", label: "People and HR", desc: "Right to work, hours, pay, training and welfare", sections: ["people"] },
  { id: "guest", label: "Good Pub Standards", desc: "The guest journey from search to goodbye: welcome, atmosphere, drinks, food, service and reasons to return", sections: ["online", "arrival", "experience", "atmosphere", "drinks", "food", "belong", "garden", "return"] },
  { id: "rooms", label: "Letting rooms", desc: "Fire safety, guest records and security for rooms to let", sections: ["rooms"] },
  { id: "legal", label: "Legal compliance", desc: "Every legal requirement across the site, no good-practice checks", sections: null, lawOnly: true },
  { id: "custom", label: "Choose sections", desc: "Pick exactly which sections to include", sections: null },
];

export const FULL_SCOPE = { type: "full", sections: null, lawOnly: false };

export function scopeFor(typeId) {
  const t = AUDIT_TYPES.find((x) => x.id === typeId) || AUDIT_TYPES[0];
  return { type: t.id, sections: t.sections ? [...t.sections] : null, lawOnly: !!t.lawOnly, extras: t.extras ? [...t.extras] : [], quick: !!t.quick };
}

// The sections (and questions) an audit covers. "All sections" (sections: null)
// leaves out optional ones, such as letting rooms, unless the scope lists them
// in extras. Sections left with no questions for this nation are dropped.
export function scopedSections(allSections, scope, nation) {
  const sc = scope || FULL_SCOPE;
  return allSections
    .filter((s) => (sc.sections ? sc.sections.includes(s.id) : !s.optional || (sc.extras || []).includes(s.id)))
    .map((s) => (sc.lawOnly ? { ...s, questions: s.questions.filter((q) => q.kind === "law") } : s))
    .map((s) => (sc.quick ? { ...s, questions: s.questions.filter((q) => q.quick || q.critical) } : s))
    .filter((s) => questionsFor(s, nation).length > 0);
}

export function scopeLabel(scope) {
  const sc = scope || FULL_SCOPE;
  const t = AUDIT_TYPES.find((x) => x.id === sc.type);
  let label = t && t.id !== "custom" ? t.label : `${sc.sections?.length ?? 0} chosen section${sc.sections?.length === 1 ? "" : "s"}`;
  if (sc.lawOnly && sc.type !== "legal") label += " · legal checks only";
  return label;
}

// ───────────── Comparing audits over time ─────────────
export const siteKey = (site) => String(site || "").trim().toLowerCase().replace(/\s+/g, " ");

const isIssue = (a) => a === "no" || a === "partial";

// The most recent earlier audit of the same site that covers at least one of
// the same checks, so the comparison is like for like.
export function findPrevious(audits, audit, secs) {
  const ids = new Set(secs.flatMap((s) => questionsFor(s, audit.nation).map((q) => q.id)));
  const earlier = (b) => b.date < audit.date || (b.date === audit.date && (b.created || 0) < (audit.created || 0));
  return audits
    .filter((b) => b.id !== audit.id && siteKey(b.site) === siteKey(audit.site) && earlier(b))
    .filter((b) => Object.entries(b.answers || {}).some(([id, e]) => ids.has(id) && e.answer && e.answer !== "na"))
    .sort((x, y) => y.date.localeCompare(x.date) || (y.created || 0) - (x.created || 0))[0] || null;
}

// Compare two audits over the current audit's checks. Only checks answered in
// both count towards fixed and repeat issues.
export function compareAudits(secs, cur, prev, nation) {
  const now = scoreAudit(secs, cur.answers || {}, nation);
  const then = scoreAudit(secs, prev.answers || {}, nation);
  const bySection = {};
  for (const s of now.bySection) {
    const p = then.bySection.find((x) => x.id === s.id);
    bySection[s.id] = { cur: s.pct, prev: p?.pct ?? null, delta: s.pct != null && p?.pct != null ? s.pct - p.pct : null };
  }
  const fixed = [], repeat = [], newIssues = [];
  for (const s of secs) {
    for (const q of questionsFor(s, nation)) {
      const c = cur.answers?.[q.id]?.answer, p = prev.answers?.[q.id]?.answer;
      if (!c || !p) continue;
      if (isIssue(p) && c === "yes") fixed.push({ q, section: s.title });
      else if (isIssue(p) && isIssue(c)) repeat.push({ q, section: s.title, was: p, now: c });
      else if (p === "yes" && isIssue(c)) newIssues.push({ q, section: s.title });
    }
  }
  return {
    prevPct: then.pct,
    pct: now.pct,
    delta: now.pct != null && then.pct != null ? now.pct - then.pct : null,
    bySection, fixed, repeat, newIssues,
  };
}

// Explicit user-triggered deep-link into Cellar Door Compliance (zero background requests).
export function complianceUrlFor({ q, nation = "E" }) {
  const n = nation === "W" ? "wales" : "england";
  const query = String(q || "").trim().slice(0, 200);
  const url = new URL("https://compliance.cellardoorhospitality.co.uk/");
  url.searchParams.set("nation", n);
  if (query) url.searchParams.set("q", query);
  return url.href;
}
