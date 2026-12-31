import { sections, sources, LAST_REVIEWED, AREAS } from "./questions.js";
import { scoreAudit, scoreSection, questionsFor, buildActions, actionSummary, AUDIT_TYPES, scopeFor, scopedSections, scopeLabel, findPrevious, compareAudits, siteKey, complianceUrlFor } from "./scoring.js";
import { createSamples } from "./sample.js";
import * as db from "./db.js";
import { toolsHome, gpView, troncView } from "./toolsui.js";
import { pnlView } from "./pnlui.js";
import { rotaView } from "./rotaui.js";
import { auditPdf, deliver, canShareFiles, fileSafe } from "./pdf.js";
import { cardsHome, cardStart, cardView } from "./cardsui.js";

const app = document.getElementById("app");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const today = () => new Date().toISOString().slice(0, 10);
const fmtDate = (d) => (d ? new Date(d + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const NATION = { E: "England", W: "Wales" };
const KIND_LABEL = { law: "Legal requirement", gp: "Good practice", std: "Pub standard" };
const ANSWERS = [
  { key: "yes", label: "Yes" },
  { key: "partial", label: "Partly" },
  { key: "no", label: "No" },
  { key: "na", label: "N/A" },
];

let current = null; // the audit being edited
// The sections this audit covers (all of them for older audits with no scope saved).
const secsFor = (a) => scopedSections(sections, a.scope, a.nation);

// Small settings kept in localStorage (can fail in some private modes, so guarded).
const pref = {
  get: (k) => { try { return localStorage.getItem("pub-audit:" + k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem("pub-audit:" + k, v); } catch {} },
};
const isInstalled = () => matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
// Ask the browser not to clear our storage under pressure (granted silently on many browsers).
// Install: Android and desktop Chrome offer a prompt we can trigger; iPhone needs Share, then Add to Home Screen.
let deferredInstall = null;
window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferredInstall = e; });
window.addEventListener("appinstalled", () => { deferredInstall = null; document.getElementById("installBtn")?.remove(); toast("Venue Audit is installed"); });
const askPersist = () => navigator.storage?.persist?.().catch(() => {});
const daysSince = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : Infinity);
const delta = (d) => (d == null ? "" : d === 0 ? '<span class="delta same">no change</span>' : `<span class="delta ${d > 0 ? "up" : "down"}">${d > 0 ? "+" : "−"}${Math.abs(d)}</span>`);

// Rebuild the action plan for the audit's current scope. Edits to actions from
// sections taken out of scope are parked, so they return if the section comes back.
function rebuildActions(a) {
  const byQ = new Map();
  for (const x of [...(a.actionArchive || []), ...(a.actions || [])]) if (x.qid) byQ.set(x.qid, x);
  a.actionArchive = [...byQ.values()];
  a.actions = buildActions(secsFor(a), a.answers, a.nation, a.date, [...a.actionArchive, ...(a.actions || []).filter((x) => !x.qid)]);
  return a.actions;
}
let photoUrls = []; // object URLs to release on navigation
let pendingSave = null;

function toast(msg) {
  const t = document.getElementById("toast");
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(t._h);
  t._h = setTimeout(() => t.classList.remove("show"), 2200);
}

// Keep one status for the most recent edit, even if earlier writes finish later.
function queueSave(actionEdit = false) {
  clearTimeout(pendingSave?.timer);
  const state = document.getElementById("saveState");
  const edit = { audit: current, hash: pendingSave?.hash || location.hash, state, actionEdit };
  pendingSave = edit;
  document.getElementById("retrySave")?.remove();
  if (state) state.textContent = "Saving…";
  if (actionEdit) flushSave();
  else edit.timer = setTimeout(flushSave, 400);
}

function flushSave() {
  const edit = pendingSave;
  if (!edit || edit.write) return edit?.write;
  clearTimeout(edit.timer);
  if (!edit.actionEdit) rebuildActions(edit.audit);
  edit.write = db.saveAudit(edit.audit).then(() => {
    if (pendingSave !== edit) return;
    pendingSave = null;
    if (edit.state) edit.state.textContent = "Saved";
  }, () => {
    if (pendingSave !== edit) return;
    edit.failed = true;
    if (!edit.state) return;
    edit.state.textContent = "Not saved";
    const retry = document.createElement("button");
    retry.id = "retrySave";
    retry.className = "btn secondary small";
    retry.textContent = "Retry";
    retry.onclick = () => {
      edit.state.tabIndex = -1;
      edit.state.focus();
      queueSave(edit.actionEdit);
      flushSave();
    };
    edit.state.after(retry);
  });
  return edit.write;
}

window.addEventListener("pagehide", () => { flushSave(); });

function releasePhotos() {
  photoUrls.forEach((u) => URL.revokeObjectURL(u));
  photoUrls = [];
}
const photoUrl = (blob) => { const u = URL.createObjectURL(blob); photoUrls.push(u); return u; };

function ratingBadge(r, pct) {
  if (!r) return '<span class="badge none">Not started</span>';
  return `<span class="badge ${r.key}">${pct !== null && r.key !== "critical" ? pct + "% · " : ""}${esc(r.label)}</span>`;
}

function header(title, back) {
  return `<header class="bar">
    ${back ? `<a class="back" href="${back}" aria-label="Back"><span aria-hidden="true">‹</span> Back</a>` : '<a href="#/" aria-label="Venue Audit home"><img class="brand" src="icon.svg" alt=""></a>'}
    <h1 tabindex="-1">${esc(title)}</h1>
    <span id="saveState" class="save" role="status" aria-live="polite"></span>
  </header>`;
}

// ───────────── Routes ─────────────
const routes = [
  [/^#?\/?$/, home],
  [/^#\/new$/, newAudit],
  [/^#\/audit\/([\w-]+)$/, overview],
  [/^#\/audit\/([\w-]+)\/s\/([\w-]+)$/, sectionView],
  [/^#\/audit\/([\w-]+)\/actions(?:\/([\w-]+))?$/, actionsView],
  [/^#\/audit\/([\w-]+)\/report$/, reportView],
  [/^#\/audit\/([\w-]+)\/scope$/, scopeView],
  [/^#\/library$/, library],
  [/^#\/backup$/, backup],
  [/^#\/site\/([^/]+)$/, history],
  [/^#\/tools$/, () => toolsHome(toolCtx())],
  [/^#\/tools\/gp$/, () => gpView(toolCtx())],
  [/^#\/tools\/tronc$/, () => troncView(toolCtx())],
  [/^#\/tools\/pnl$/, () => pnlView(toolCtx())],
  [/^#\/tools\/rota$/, () => rotaView(toolCtx())],
  [/^#\/cards$/, () => cardsHome(toolCtx())],
  [/^#\/cards\/new\/([\w-]+)$/, (c) => cardStart(toolCtx(), c)],
  [/^#\/cards\/r\/([\w-]+)$/, (id) => cardView(toolCtx(), id)],
];
const toolCtx = () => ({ app, header, esc, toast, pref, fmtDate, pdfButtons, wirePdfButtons, deliver, uid: db.uid });

// "Download PDF" (and "Share" where the phone supports sharing files).
function pdfButtons(label = "Download PDF", { print = false } = {}) {
  return `<div class="no-print row pdf-row">
    <button class="btn" data-pdf="download">${label}</button>
    ${canShareFiles() ? '<button class="btn secondary" data-pdf="share">Share</button>' : ""}
    ${print ? '<button class="link" data-pdf="print">Print</button>' : ""}</div>`;
}
function wirePdfButtons(make, filename) {
  app.querySelectorAll("[data-pdf]").forEach((b) => b.addEventListener("click", async () => {
    if (b.dataset.pdf === "print") return window.print();
    const all = app.querySelectorAll("[data-pdf]");
    const was = b.textContent;
    all.forEach((x) => (x.disabled = true));
    b.textContent = "Making PDF…";
    try {
      const how = await deliver(await make(), filename(), b.dataset.pdf);
      if (how === "downloaded") toast("PDF saved to your downloads");
    } catch (e) { toast(e.message || "Couldn't make the PDF"); }
    finally { b.textContent = was; all.forEach((x) => (x.disabled = false)); }
  }));
}
const pdfHelpers = () => ({ scopeLabel, fmtDate, NATION, AREAS, LAST_REVIEWED, questionsFor });

let firstRoute = true;
let pendingToast = null; // shown after the next page has drawn, so navigation doesn't hide it
async function router() {
  await flushSave();
  if (pendingSave) {
    // Stay with the draft on failure unless the user explicitly discards it.
    if (!pendingSave.failed || !confirm("Changes not saved. Leave and discard these edits?")) {
      window.history.replaceState(null, "", pendingSave.hash);
      return;
    }
    current = null;
    pendingSave = null;
  }
  releasePhotos();
  document.getElementById("toast").classList.remove("show");
  const h = location.hash || "#/";
  for (const [re, fn] of routes) {
    const m = h.match(re);
    if (m) {
      window.scrollTo(0, 0);
      try { await fn(...m.slice(1)); } catch (e) { app.innerHTML = `${header("Something went wrong", "#/")}<main id="main" tabindex="-1"><p class="card">${esc(e.message)}</p></main>`; }
      app.querySelectorAll("textarea").forEach(autogrow);
      if (firstRoute) firstRoute = false; else app.querySelector("h1")?.focus({ preventScroll: true });
      if (pendingToast) { toast(pendingToast); pendingToast = null; }
      return;
    }
  }
  location.hash = "#/";
}

async function loadAudit(id) {
  if (current?.id !== id) current = await db.getAudit(id);
  if (!current) throw new Error("That audit couldn't be found on this device.");
  return current;
}

// ───────────── Home ─────────────
async function home() {
  current = null;
  const audits = (await db.listAudits()).sort((x, y) => y.date.localeCompare(x.date) || (y.created || 0) - (x.created || 0));
  const real = audits.filter((a) => !a.sample);
  const hasSample = audits.some((a) => a.sample);
  const backupDays = daysSince(pref.get("lastBackup"));
  const nudges = [];
  if (real.length && !isInstalled() && pref.get("hideInstall") !== "1") nudges.push(`<section class="card nudge" id="installNudge">
      <strong>Add Venue Audit to your home screen</strong>
      <p class="small">It opens like an app, works with no signal, and stops your phone clearing your audits if you don't use it for a while.</p>
      <p class="small muted"><strong>iPhone:</strong> in Safari, tap Share, then Add to Home Screen. <strong>Android:</strong> in Chrome, tap ⋮, then Add to Home screen or Install app.</p>
      <button class="link" id="hideInstall">Hide this</button></section>`);
  if (real.length && backupDays > 30) nudges.push(`<section class="card nudge warn"><strong>${backupDays === Infinity ? "You haven't saved a backup yet" : `Last backup was ${backupDays} days ago`}</strong>
      <p class="small">Your audits are only on this device. <a href="#/backup">Download a backup</a> to keep them safe.</p></section>`);
  const rows = audits.map((a) => {
    const s = scoreAudit(secsFor(a), a.answers || {}, a.nation);
    const acts = actionSummary(a.actions || []);
    return `<a class="card audit-row" href="#/audit/${a.id}">
      <div><strong>${esc(a.site)}</strong>${a.sample ? ' <span class="tag sample">Sample</span>' : ""}<div class="muted">${esc(scopeLabel(a.scope))} · ${fmtDate(a.date)} · ${NATION[a.nation]}</div></div>
      <div class="right">${ratingBadge(s.rating, s.pct)}<div class="muted small">${s.answered}/${s.total} answered${acts.open ? ` · ${acts.open} open action${acts.open > 1 ? "s" : ""}` : ""}</div></div>
    </a>`;
  }).join("");
  app.innerHTML = `${header("Venue Audit")}
  <main id="main" tabindex="-1">
    <section class="hero">
      <p class="kicker">Cellar Door Hospitality</p>
      <h2>Free venue &amp; pub audits for independents and small operators.</h2>
      <p class="hero-lead">Know what to check, what needs fixing first, and how to follow it up.</p>
      ${real.length ? "" : `<p class="small">${countQuestions()} checks in the full library across England and Wales, scoped to each venue and marked as a legal requirement, good practice or hospitality standard (cellar, beer-line and pub-specific checks can be marked N/A for bars, restaurants or cafés). Audit the whole site or one area, add photos, and download an action plan for your team. Free, no login, and everything stays on this device.</p>`}
      <div class="hero-actions"><a class="btn" href="#/new">Start a new audit</a>
      ${hasSample ? "" : '<button class="btn secondary" id="trySample">Try sample audit</button>'}</div>
    </section>
    ${nudges.join("")}
    ${real.length ? "" : `<details class="card how">
      <summary><strong>How Venue Audit works (3 steps &amp; check labels)</strong></summary>
      <ol>
        <li><strong>Walk the pub.</strong> Answer each check Yes, Partly, No or N/A. Tap <em>Guidance and the law</em> if you're not sure, and add a photo.</li>
        <li><strong>See what to fix first.</strong> Critical items come first, then legal requirements (within 7 days), then good practice (within 30 days).</li>
        <li><strong>Hand it over.</strong> Give the action plan to your team as a PDF checklist, and audit again later to see what's improved.</li>
      </ol>
      <p class="small muted">Every check has a label. <strong>Legal requirement</strong>: the law says you must. <strong>Good practice</strong>: what well-run pubs do to stay safe. <strong>Pub standard</strong>: what guests see, feel and remember, from the welcome to the goodbye.</p>
    </details>`}
    <h3>Your audits</h3>
    ${rows || '<p class="muted">No audits yet. Start one above, or try the sample to see how it works.</p>'}
    ${hasSample ? '<p><button class="link danger" id="clearSample">Remove the sample audits</button></p>' : ""}
    <h3>Tools</h3>
    <div class="tools-home">
      <a class="card tool-row" href="#/cards"><strong>Shift cards</strong><span class="muted small">Opening walk, briefing sheet, peak reset, event day, close and service recovery</span></a>
      <a class="card tool-row" href="#/tools/gp"><strong>GP calculator</strong><span class="muted small">Food and drinks GP, and the price you need to hit your target</span></a>
      <a class="card tool-row" href="#/tools/tronc"><strong>Tronc calculator</strong><span class="muted small">Share tips by hours and role, and print a payout sheet</span></a>
      <a class="card tool-row" href="#/tools/pnl"><strong>P&amp;L planner</strong><span class="muted small">Plan a first year (pubs, bars, restaurants, cafés): profit, break-even, April 2027 wage stress test &amp; cash</span></a>
      <a class="card tool-row" href="#/tools/rota"><strong>Rota legal &amp; cost checker</strong><span class="muted small">Check breaks, 11h/12h overnight rest, under-18 limits and labour % before posting</span></a>
    </div>
    <details class="card data-note"><summary><strong>How your data is stored</strong></summary>
      <ul class="small">
        <li>Your audits, photos and action plans are saved <strong>only on this device</strong>, in this browser. Nothing is sent to a server, and nobody else can see them, including whoever runs this site.</li>
        <li>There's no account and no sync. An audit done on your phone isn't on your laptop. Use <a href="#/backup">Backup and restore</a> to move audits between devices.</li>
        <li>Clearing your browser data, or using private browsing, deletes them. On iPhone, Safari can clear sites you haven't used for a few weeks, so add Venue Audit to your home screen.</li>
        <li>Download a backup regularly. It's one file you can keep in your email or cloud storage.</li>
      </ul></details>
    <nav class="links">
      <a href="#/library">Law and guidance library</a>
      <a href="#/backup">Backup and restore</a>
      ${isInstalled() ? "" : '<button class="link" id="installBtn">Install the app</button>'}
      <a href="https://cellardoorhospitality.co.uk/">Cellar Door home</a>
      <a href="https://compliance.cellardoorhospitality.co.uk/">UK hospitality law &amp; guidance</a>
      <a href="https://cellardoorhospitality.co.uk/good-pub-guide/">Joe's Good Pub Guide</a>
      <a href="https://joepalo.github.io/pub-ops-toolkit/">Pub Ops Toolkit</a>
      <a href="https://cellardoorhospitality.co.uk/guides/">Guides</a>
      <a href="https://cellardoorhospitality.co.uk/privacy/">Privacy</a>
    </nav>
    <section class="card" id="installHelp" hidden>
      <h3>Install Venue Audit</h3>
      <p class="small"><strong>iPhone or iPad:</strong> open this page in Safari, tap Share, then <strong>Add to Home Screen</strong>.</p>
      <p class="small"><strong>Android:</strong> in Chrome, tap ⋮, then <strong>Install app</strong> or <strong>Add to Home screen</strong>.</p>
      <p class="small muted">Once installed it opens like an app, works with no signal, and keeps your audits safer from browser clean-ups.</p>
    </section>
    <p class="muted small">Guidance, not legal advice. Always check the premises licence conditions and local authority advice. Last reviewed ${LAST_REVIEWED}.</p>
    <div class="smallprint"><img src="img/wordmark-centred-on-light.svg" alt="Cellar Door Hospitality">Built from the other side of the bar</div>
  </main>`;
  document.getElementById("installBtn")?.addEventListener("click", async () => {
    if (deferredInstall) {
      deferredInstall.prompt();
      try { await deferredInstall.userChoice; } catch {}
      deferredInstall = null;
    } else {
      const help = document.getElementById("installHelp");
      help.hidden = !help.hidden;
      if (!help.hidden) help.scrollIntoView({ behavior: "smooth", block: "nearest" });
    }
  });
  document.getElementById("trySample")?.addEventListener("click", async () => {
    askPersist();
    const id = await createSamples(db, today());
    toast("Sample audits added. They're made up, so explore freely.");
    location.hash = `#/audit/${id}`;
  });
  document.getElementById("clearSample")?.addEventListener("click", (e) => confirmInline(e.target, "Remove both sample audits and their photos?", async () => {
    for (const a of audits.filter((x) => x.sample)) await db.deleteAudit(a.id);
    router();
  }));
  document.getElementById("hideInstall")?.addEventListener("click", () => { pref.set("hideInstall", "1"); document.getElementById("installNudge").remove(); });
}

function countQuestions(nation) {
  return sections.reduce((n, s) => n + (nation ? questionsFor(s, nation).length : s.questions.length), 0);
}

// ───────────── New audit ─────────────
function newAudit() {
  app.innerHTML = `${header("New audit", "#/")}
  <main id="main" tabindex="-1">
    <form class="card form" id="newForm">
      <label>Pub or site name<input name="site" required placeholder="e.g. The Fox &amp; Lantern"></label>
      <label>Auditor<input name="auditor" placeholder="Your name (optional)"></label>
      <label>Date<input name="date" type="date" value="${today()}" required></label>
      <label>Country (sets which laws apply)
        <select name="nation"><option value="W">Wales</option><option value="E">England</option></select>
      </label>
      <p class="muted small" style="margin-top:-6px">Scotland or Northern Ireland? <a href="https://compliance.cellardoorhospitality.co.uk/">Use Cellar Door Compliance</a> for four-nation legal guidance.</p>
      <label>Manager on duty<input name="manager" placeholder="Optional"></label>
      ${scopePicker(scopeFor("full"))}
      <button class="btn big" type="submit">Start audit</button>
    </form>
  </main>`;
  const form = document.getElementById("newForm");
  wireScopePicker(form, () => form.nation.value);
  document.getElementById("newForm").addEventListener("submit", async (e) => {
    e.preventDefault();
    const scope = readScope(e.target);
    if (!scope) return;
    const f = Object.fromEntries(new FormData(e.target));
    const [site, auditor, manager] = [f.site, f.auditor, f.manager].map((v) => String(v || "").trim().replace(/\s+/g, " "));
    const { date, nation } = f;
    if (!site) { toast("Enter the pub or site name"); e.target.site.value = ""; e.target.site.focus(); return; }
    if (!scopeHasChecks(scope, nation)) return;
    current = { id: db.uid("audit"), site, auditor, date, nation, manager, scope, answers: {}, actions: [], created: Date.now() };
    await db.saveAudit(current);
    askPersist();
    location.hash = `#/audit/${current.id}`;
  });
}

// ───────────── Audit type picker ─────────────
function scopePicker(scope) {
  const custom = scope.type === "custom";
  const chosen = new Set(scope.sections || sections.filter((s) => !s.optional || (scope.extras || []).includes(s.id)).map((s) => s.id));
  const group = (area) => sections.filter((s) => s.area === area).map((s) => `<label class="inline"><input type="checkbox" name="sec" value="${s.id}" ${chosen.has(s.id) ? "checked" : ""}> ${esc(s.title)}</label>`).join("");
  return `<fieldset class="types"><legend>What are you auditing?</legend>
    ${AUDIT_TYPES.map((t) => `<label class="type"><input type="radio" name="type" value="${t.id}" ${scope.type === t.id ? "checked" : ""}><span><strong>${esc(t.label)}</strong><small>${esc(t.desc)}</small></span></label>`).join("")}
  </fieldset>
  <div class="sec-pick" ${custom ? "" : "hidden"}>
    <div class="row small-gap"><button type="button" class="link" data-pick="all">Select all</button><button type="button" class="link" data-pick="none">Clear</button></div>
    ${AREAS.map((ar) => `<h4>${esc(ar)}</h4>${group(ar)}`).join("")}
  </div>
  <label class="inline law-toggle"><input type="checkbox" name="lawOnly" ${scope.lawOnly ? "checked" : ""}> Legal checks only (leave out good practice)</label>
  <p class="muted small scope-count" aria-live="polite"></p>`;
}

function readScope(form) {
  const type = form.querySelector("input[name=type]:checked")?.value || "full";
  const lawOnly = form.querySelector("input[name=lawOnly]").checked;
  if (type === "custom") {
    const picked = [...form.querySelectorAll("input[name=sec]:checked")].map((x) => x.value);
    if (!picked.length) { toast("Choose at least one section"); return null; }
    return { type, sections: picked, lawOnly };
  }
  if (type === "legal" && !lawOnly) return { ...scopeFor("full"), lawOnly: false };
  return { ...scopeFor(type), lawOnly };
}

// An audit must contain at least one check for its country.
function scopeHasChecks(scope, nation) {
  const ok = scopedSections(sections, scope, nation).some((s) => questionsFor(s, nation).length > 0);
  if (!ok) toast("No checks in that selection. Add a section or turn off Legal checks only.");
  return ok;
}

function wireScopePicker(form, nation) {
  const pick = form.querySelector(".sec-pick");
  const count = () => {
    const sc = form.querySelector("input[name=type]:checked")?.value === "custom"
      ? { type: "custom", sections: [...form.querySelectorAll("input[name=sec]:checked")].map((x) => x.value), lawOnly: form.lawOnly.checked }
      : { ...scopeFor(form.querySelector("input[name=type]:checked")?.value), lawOnly: form.lawOnly.checked };
    const secs = scopedSections(sections, sc, nation());
    const n = secs.reduce((t, s) => t + questionsFor(s, nation()).length, 0);
    form.querySelector(".scope-count").textContent = n ? `${n} checks in ${secs.length} section${secs.length === 1 ? "" : "s"}` : "No checks selected";
  };
  form.querySelectorAll("input[name=type]").forEach((r) => r.addEventListener("change", () => {
    const t = AUDIT_TYPES.find((x) => x.id === r.value);
    if (r.value === "custom") pick.hidden = false;
    else {
      pick.hidden = true;
      const ids = new Set(t.sections || sections.filter((s) => !s.optional || (t.extras || []).includes(s.id)).map((s) => s.id));
      form.querySelectorAll("input[name=sec]").forEach((c) => (c.checked = ids.has(c.value)));
      form.lawOnly.checked = !!t.lawOnly;
    }
    count();
  }));
  pick.querySelectorAll("[data-pick]").forEach((b) => b.addEventListener("click", () => {
    form.querySelectorAll("input[name=sec]").forEach((c) => (c.checked = b.dataset.pick === "all"));
    count();
  }));
  form.addEventListener("change", (e) => {
    if (e.target.name === "lawOnly" && !e.target.checked && form.querySelector("input[name=type]:checked")?.value === "legal") {
      form.querySelector("input[name=type][value=full]").checked = true;
    }
    count();
  });
  count();
}

async function scopeView(id) {
  const a = await loadAudit(id);
  app.innerHTML = `${header("What's included", `#/audit/${a.id}`)}
  <main id="main" tabindex="-1">
    <form class="card form" id="scopeForm">
      <p class="muted small">Answers you've already given are kept. If you take a section out and add it back later, they come back too.</p>
      ${scopePicker(a.scope || scopeFor("full"))}
      <button class="btn big" type="submit">Save</button>
    </form>
  </main>`;
  const form = document.getElementById("scopeForm");
  wireScopePicker(form, () => a.nation);
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    const scope = readScope(form);
    if (!scope || !scopeHasChecks(scope, a.nation)) return;
    a.scope = scope;
    rebuildActions(a);
    await db.saveAudit(a);
    location.hash = `#/audit/${a.id}`;
  });
}

// ───────────── Overview ─────────────
async function overview(id) {
  const a = await loadAudit(id);
  const secs = secsFor(a);
  const s = scoreAudit(secs, a.answers, a.nation);
  const acts = actionSummary(a.actions || []);
  const all = await db.listAudits();
  const prev = findPrevious(all, a, secs);
  const cmp = prev ? compareAudits(secs, a, prev, a.nation) : null;
  const siteCount = all.filter((b) => siteKey(b.site) === siteKey(a.site)).length;
  const areas = AREAS.filter((area) => s.bySection.some((x) => x.area === area)).map((area) => `
    <h3>${area} ${s.byArea[area]?.pct != null ? `<span class="muted">· ${s.byArea[area].pct}%</span>` : ""}</h3>
    ${s.bySection.filter((x) => x.area === area).map((x) => `
      <a class="card section-row" href="#/audit/${a.id}/s/${x.id}">
        <div><strong>${esc(x.title)}</strong><div class="progress"><span style="width:${Math.round((x.answered / x.total) * 100)}%"></span></div></div>
        <div class="right">${x.pct != null ? `<span class="pct ${pctClass(x.pct)}">${x.pct}%</span>` : '<span class="muted small">—</span>'}${cmp ? delta(cmp.bySection[x.id]?.delta) : ""}
        ${x.criticalFails.length ? '<span class="badge critical small">critical</span>' : ""}
        <div class="muted small">${x.answered}/${x.total}</div></div>
      </a>`).join("")}`).join("");
  app.innerHTML = `${header(a.site, "#/")}
  <main id="main" tabindex="-1">
    <section class="card summary">
      <div>${ratingBadge(s.rating, s.pct)}</div>
      <div class="scope-line"><strong>${esc(scopeLabel(a.scope))}</strong> <a href="#/audit/${a.id}/scope">Change what's included</a></div>
      <div class="muted">${[fmtDate(a.date), NATION[a.nation], esc(a.auditor || "")].filter(Boolean).join(" · ")}</div>
      <div class="muted">${s.answered} of ${s.total} checks answered</div>
      ${s.criticalFails.length ? `<div class="alert"><strong>Fix now (not met):</strong><ul>${s.criticalFails.map((q) => {
        const actId = a.actions?.find((x) => x.qid === q.id)?.id || `act-${q.id}`;
        return `<li><span>${esc(q.q)}</span> <a class="alert-act-link" href="#/audit/${a.id}/actions/${esc(actId)}">View critical action →</a></li>`;
      }).join("")}</ul></div>` : ""}
      <div class="row">
        <a class="btn" href="#/audit/${a.id}/actions">Action plan${acts.open ? ` (${acts.open})` : ""}</a>
        <a class="btn secondary" href="#/audit/${a.id}/report">Report</a>
      </div>
    </section>
    ${cmp ? compareCard(cmp, prev) : ""}
    ${siteCount > 1 ? `<p><a href="#/site/${encodeURIComponent(siteKey(a.site))}">All ${siteCount} audits for ${esc(a.site)} ›</a></p>` : ""}
    ${areas}
    <button class="link danger" id="del">Delete this audit</button>
  </main>`;
  document.getElementById("del").addEventListener("click", (e) => confirmInline(e.target, "Delete this audit and its photos?", async () => {
    await db.deleteAudit(a.id);
    current = null;
    location.hash = "#/";
  }));
}

function compareCard(c, prev) {
  const list = (items, cls) => items.length ? `<ul class="small ${cls}">${items.map((x) => `<li>${esc(x.q.q)} <span class="muted">· ${esc(x.section)}</span></li>`).join("")}</ul>` : "";
  return `<section class="card compare">
    <h3>Since the last audit</h3>
    <p class="muted small">${fmtDate(prev.date)} · ${esc(scopeLabel(prev.scope))}. Each score covers the checks that audit answered.</p>
    <div class="cmp-score"><span>${c.prevPct != null ? c.prevPct + "%" : "—"}</span> <span class="muted small">then</span> <span>${c.pct != null ? c.pct + "%" : "—"}</span> ${delta(c.delta)}</div>
    <div class="cmp-counts">
      <span class="ok-text"><strong>${c.fixed.length}</strong> fixed</span>
      <span class="danger-text"><strong>${c.repeat.length}</strong> repeat issue${c.repeat.length === 1 ? "" : "s"}</span>
      <span><strong>${c.newIssues.length}</strong> new issue${c.newIssues.length === 1 ? "" : "s"}</span>
    </div>
    ${c.repeat.length ? `<details open><summary>Repeat issues: not fixed since last time</summary>${list(c.repeat, "repeat")}</details>` : ""}
    ${c.newIssues.length ? `<details><summary>New issues</summary>${list(c.newIssues, "")}</details>` : ""}
    ${c.fixed.length ? `<details><summary>Fixed since last time</summary>${list(c.fixed, "fixed")}</details>` : ""}
  </section>`;
}

const pctClass = (p) => (p >= 90 ? "excellent" : p >= 75 ? "good" : p >= 60 ? "improve" : "poor");

function confirmInline(btn, text, onYes) {
  const box = document.createElement("div");
  box.className = "card confirm";
  box.innerHTML = `<p>${esc(text)}</p><button class="btn danger">Yes, delete</button> <button class="btn secondary">Cancel</button>`;
  btn.replaceWith(box);
  const [yes, no] = box.querySelectorAll("button");
  yes.onclick = onYes;
  no.onclick = () => box.replaceWith(btn);
}

// ───────────── Section ─────────────
async function sectionView(id, sid) {
  const a = await loadAudit(id);
  const list = secsFor(a);
  const idx = list.findIndex((s) => s.id === sid);
  const sec = list[idx];
  if (!sec) throw new Error("That section isn't part of this audit. Use \"Change what's included\" to add it.");
  const photos = await db.listPhotos(a.id);
  const qs = questionsFor(sec, a.nation);
  const prev = list[idx - 1], next = list[idx + 1];
  app.innerHTML = `${header(sec.title, `#/audit/${a.id}`)}
  <main id="main" tabindex="-1">
    <p class="muted">${esc(sec.area)} · ${esc(sec.intro)}</p>
    <div id="secScore" class="card slim"></div>
    ${qs.map((q, i) => questionCard(q, i + 1, a, photos.filter((p) => p.qid === q.id))).join("")}
    <nav class="pager">
      ${prev ? `<a class="btn secondary" href="#/audit/${a.id}/s/${prev.id}">‹ ${esc(prev.title)}</a>` : "<span></span>"}
      ${next ? `<a class="btn" href="#/audit/${a.id}/s/${next.id}">${esc(next.title)} ›</a>` : `<a class="btn" href="#/audit/${a.id}">Finish ›</a>`}
    </nav>
  </main>`;
  updateSectionScore(sec, a);

  app.querySelectorAll(".answers button").forEach((b) => b.addEventListener("click", () => {
    const qid = b.dataset.q;
    const entry = (a.answers[qid] ||= {});
    entry.answer = entry.answer === b.dataset.a ? undefined : b.dataset.a;
    if (!entry.answer) delete entry.answer;
    b.parentElement.querySelectorAll("button").forEach((x) => { x.classList.toggle("on", x.dataset.a === entry.answer); x.setAttribute("aria-pressed", String(x.dataset.a === entry.answer)); });
    b.closest(".q").dataset.answer = entry.answer || "";
    updateSectionScore(sec, a);
    queueSave();
  }));
  app.querySelectorAll("textarea[data-q]").forEach((t) => t.addEventListener("input", () => {
    (a.answers[t.dataset.q] ||= {}).note = t.value;
    queueSave();
  }));
  app.querySelectorAll("input[type=file][data-q]").forEach((inp) => inp.addEventListener("change", async () => {
    const qid = inp.dataset.q;
    let saved = 0, failed = 0;
    for (const file of inp.files) {
      try {
        const blob = await db.compressImage(file);
        const p = { id: db.uid("photo"), auditId: a.id, qid, blob, created: Date.now() };
        await db.savePhoto(p);
        inp.closest(".q").querySelector(".thumbs").insertAdjacentHTML("beforeend", thumb(p));
        saved++;
      } catch { failed++; }
    }
    inp.value = "";
    toast(failed
      ? `${saved ? `${saved} photo${saved > 1 ? "s" : ""} saved. ` : ""}${failed} file${failed > 1 ? "s" : ""} couldn't be read as a photo, so ${failed > 1 ? "they weren't" : "it wasn't"} saved.`
      : saved > 1 ? `${saved} photos saved` : "Photo saved");
  }));
  app.querySelector("main").addEventListener("click", async (e) => {
    const del = e.target.closest("[data-del-photo]");
    if (del) {
      await db.deletePhoto(del.dataset.delPhoto);
      del.closest(".thumb").remove();
    }
  });
}

function thumb(p) {
  return `<span class="thumb"><img src="${photoUrl(p.blob)}" alt="Audit photo"><button type="button" data-del-photo="${p.id}" aria-label="Remove photo">×</button></span>`;
}

function questionCard(q, n, a, photos) {
  const entry = a.answers[q.id] || {};
  return `<article class="card q" data-answer="${entry.answer || ""}">
    <div class="tags">
      <span class="tag ${q.kind}">${KIND_LABEL[q.kind]}</span>
      ${q.critical ? '<span class="tag critical">Critical</span>' : ""}
      ${q.nation !== "EW" ? `<span class="tag nation">${NATION[q.nation]} only</span>` : ""}
    </div>
    <h4><span class="n">${n}.</span> ${esc(q.q)}</h4>
    <details><summary>Guidance and the law</summary>
      <p><strong>What good looks like:</strong> ${esc(q.guide)}</p>
      <p><strong>Source:</strong> ${esc(q.ref)}</p>
      ${q.critical ? "<p><strong>Why it's critical:</strong> a No here is a serious legal or safety risk, so it should be fixed straight away.</p>" : ""}
    </details>
    <div class="answers">${ANSWERS.map((x) => `<button type="button" data-q="${q.id}" data-a="${x.key}" class="${x.key}${entry.answer === x.key ? " on" : ""}" aria-pressed="${entry.answer === x.key}">${x.label}</button>`).join("")}</div>
    ${q.kind === "law" ? `<div class="law-check-row no-print"><a class="law-link" href="${esc(complianceUrlFor({ q: q.q, nation: a.nation }))}" target="_blank" rel="noopener noreferrer">Check UK law &amp; guidance →</a><span class="muted small">Opens online · nothing from this audit is sent</span></div>` : ""}
    <textarea data-q="${q.id}" rows="2" placeholder="Notes (what you saw, who you spoke to)">${esc(entry.note || "")}</textarea>
    <div class="photo-row">
      <label class="btn secondary small">Add photo<input type="file" accept="image/*" capture="environment" data-q="${q.id}" multiple hidden></label>
      <span class="thumbs">${photos.map(thumb).join("")}</span>
    </div>
  </article>`;
}

function updateSectionScore(sec, a) {
  const r = scoreSection(sec, a.answers, a.nation);
  const el = document.getElementById("secScore");
  if (el) el.innerHTML = `<span>${r.answered}/${r.total} answered</span>${r.pct != null ? `<span class="pct ${pctClass(r.pct)}">${r.pct}%</span>` : ""}${r.criticalFails.length ? '<span class="badge critical small">critical fail</span>' : ""}`;
}

// ───────────── Actions ─────────────
async function actionsView(id, focusActId) {
  const a = await loadAudit(id);
  rebuildActions(a);
  await db.saveAudit(a);
  const sum = actionSummary(a.actions);
  const prLabel = { now: "Immediately", week: "Within 7 days", month: "Within 30 days", custom: "Added" };
  app.innerHTML = `${header("Action plan", `#/audit/${a.id}`)}
  <main id="main" tabindex="-1">
    <section class="card summary">
      <div id="actTotals" aria-live="polite">${totalsHtml(sum)}</div>
      <p class="muted small">Every No or Partly answer becomes an action. Deadlines are set by risk: critical items now, legal items within 7 days, good practice within 30 days. Edit anything you like.</p>
      <label class="inline"><input type="checkbox" id="hideDone"> Hide completed</label>
    </section>
    <div id="actList">${a.actions.map((x) => actionCard(x, prLabel, a.nation)).join("") || '<p class="muted">No actions yet. Answer some checks first.</p>'}</div>
    <button class="btn secondary" id="addAct">Add your own action</button>
    <h3>Give it to the team</h3>
    <p class="muted small">A one-page checklist with owners, deadlines and a tick box for each action.</p>
    ${pdfButtons("Download action plan PDF")}
  </main>`;
  wirePdfButtons(() => {
    const secs = secsFor(a);
    return auditPdf({ audit: a, secs, score: scoreAudit(secs, a.answers, a.nation), mode: "actions", h: pdfHelpers() });
  }, () => `${fileSafe(a.site)}-action-plan-${a.date}.pdf`);

  const list = document.getElementById("actList");
  if (focusActId) {
    const focusCard = list.querySelector(`[data-act="${CSS.escape(focusActId)}"]`);
    if (focusCard) {
      focusCard.classList.add("act-focus");
      focusCard.scrollIntoView({ block: "center" });
    }
  }
  list.addEventListener("input", (e) => {
    const card = e.target.closest("[data-act]");
    if (!card) return;
    const act = a.actions.find((x) => x.id === card.dataset.act);
    act[e.target.name] = e.target.value;
    if (e.target.name === "notes") {
      act.notesEdited = true;
      delete act.legacyNotesSnapshot;
      card.querySelector(".legacy-note-tag")?.remove();
    }
    if (e.target.name === "status") card.dataset.status = e.target.value;
    if (e.target.name === "status" || e.target.name === "due") document.getElementById("actTotals").innerHTML = totalsHtml(actionSummary(a.actions));
    queueSave(true);
  });
  document.getElementById("hideDone").addEventListener("change", (e) => list.classList.toggle("hide-done", e.target.checked));
  document.getElementById("addAct").addEventListener("click", () => {
    const act = { id: db.uid("act"), section: "Added by auditor", issue: "", action: "", owner: "", due: today(), status: "open", priority: "custom", notes: "" };
    a.actions.push(act);
    queueSave(true);
    document.getElementById("actTotals").innerHTML = totalsHtml(actionSummary(a.actions));
    list.insertAdjacentHTML("beforeend", actionCard(act, prLabel, a.nation));
    list.lastElementChild.querySelector("textarea").focus();
  });
}

function totalsHtml(sum) {
  return `<strong>${sum.open}</strong> open · <strong>${sum.done}</strong> done${sum.overdue ? ` · <span class="danger-text">${sum.overdue} overdue</span>` : ""}`;
}

function actionCard(x, prLabel, nation) {
  return `<article class="card act" data-act="${x.id}" data-status="${x.status}">
    <div class="tags"><span class="tag pr-${x.priority}">${prLabel[x.priority] || ""}</span>${x.critical ? '<span class="tag critical">Critical</span>' : ""}<span class="muted small">${esc(x.section)}</span></div>
    ${x.qid ? `<p class="issue">${x.answer === "no" ? "Not met" : "Partly met"}: ${esc(x.issue)}</p>` : `<label>Issue<input name="issue" value="${esc(x.issue)}"></label>`}
    ${x.qid && x.finding ? `<div class="act-finding"><span class="act-field-label">Current finding</span><p>${esc(x.finding)}</p></div>` : ""}
    ${x.qid && x.initialFinding && x.initialFinding !== x.finding ? `<div class="act-snapshot"><span class="act-field-label">Original finding snapshot</span><p>${esc(x.initialFinding)}</p></div>` : ""}
    ${x.kind === "law" && x.issue ? `<div class="law-check-row no-print"><a class="law-link" href="${esc(complianceUrlFor({ q: x.issue, nation }))}" target="_blank" rel="noopener noreferrer">Check UK law &amp; guidance →</a><span class="muted small">Opens online · nothing from this audit is sent</span></div>` : ""}
    <label>Action<textarea name="action" rows="2">${esc(x.action)}</textarea></label>
    <div class="grid3">
      <label>Owner<input name="owner" value="${esc(x.owner)}" placeholder="Who"></label>
      <label>Due<input name="due" type="date" value="${esc(x.due)}"></label>
      <label>Status<select name="status">
        ${["open", "in-progress", "done"].map((s) => `<option value="${s}" ${x.status === s ? "selected" : ""}>${s === "in-progress" ? "In progress" : s[0].toUpperCase() + s.slice(1)}</option>`).join("")}
      </select></label>
    </div>
    <label>Action notes${x.legacyNotesSnapshot ? ' <span class="legacy-note-tag">Saved note from earlier version — may reflect an earlier finding snapshot</span>' : ""}<textarea name="notes" rows="2" placeholder="Follow-up notes, contractor details, progress">${esc(x.notes)}</textarea></label>
  </article>`;
}

// ───────────── Report ─────────────
async function reportView(id) {
  const a = await loadAudit(id);
  const secs = secsFor(a);
  rebuildActions(a);
  const s = scoreAudit(secs, a.answers, a.nation);
  const photos = await db.listPhotos(a.id);
  const prev = findPrevious(await db.listAudits(), a, secs);
  const cmp = prev ? compareAudits(secs, a, prev, a.nation) : null;
  const findings = [];
  for (const sec of secs) {
    for (const q of questionsFor(sec, a.nation)) {
      const e = a.answers[q.id];
      if (!e?.answer || e.answer === "yes" || e.answer === "na") {
        if (!photos.some((p) => p.qid === q.id) && !e?.note) continue;
      }
      findings.push({ sec, q, e: e || {}, photos: photos.filter((p) => p.qid === q.id) });
    }
  }
  const label = { yes: "Yes", partial: "Partly", no: "No", na: "N/A" };
  app.innerHTML = `${header("Report", `#/audit/${a.id}`)}
  <main id="main" tabindex="-1" class="report">
    ${pdfButtons("Download PDF", { print: true })}
    <section class="r-head">
      <div class="r-brand"><img src="img/wordmark-on-light.svg" alt="Cellar Door Hospitality"><span>Venue Audit report</span></div>
      <h2>${esc(a.site)}</h2>
      <p><strong>${esc(scopeLabel(a.scope))} audit</strong></p>
      <p>${fmtDate(a.date)} · ${NATION[a.nation]} · Auditor: ${esc(a.auditor || "—")}${a.manager ? ` · Manager on duty: ${esc(a.manager)}` : ""}</p>
      <div class="r-score">${ratingBadge(s.rating, s.pct)}</div>
      <p class="muted">${s.answered} of ${s.total} checks answered${s.complete ? "" : " (audit not complete)"}</p>
    </section>
    ${s.criticalFails.length ? `<section class="alert"><strong>Critical items not met: fix now</strong><ul>${s.criticalFails.map((q) => `<li>${esc(q.q)}</li>`).join("")}</ul></section>` : ""}
    ${cmp ? `<h3>Compared with the last audit</h3>
    <p>Last audit ${fmtDate(prev.date)} (${esc(scopeLabel(prev.scope))}): ${cmp.prevPct ?? "—"}%, now ${cmp.pct ?? "—"}% ${delta(cmp.delta)}. ${cmp.fixed.length} fixed, ${cmp.repeat.length} repeat, ${cmp.newIssues.length} new.</p>
    ${cmp.repeat.length ? `<p><strong>Repeat issues</strong></p><ul>${cmp.repeat.map((x) => `<li>${esc(x.q.q)} <span class="muted small">· ${esc(x.section)}</span></li>`).join("")}</ul>` : ""}` : ""}
    <h3>Scores by section</h3>
    <div class="table-scroll"><table class="r-table sec-tbl">
      <tr><th>Section</th><th>Area</th><th class="num">Score</th><th class="num">Answered</th></tr>
      ${s.bySection.map((x) => `<tr><td>${esc(x.title)}</td><td>${esc(x.area)}</td><td class="num">${x.pct != null ? x.pct + "%" : "—"}${cmp ? " " + delta(cmp.bySection[x.id]?.delta) : ""}</td><td class="num">${x.answered}/${x.total}</td></tr>`).join("")}
      ${AREAS.filter((ar) => s.byArea[ar]).map((ar) => `<tr class="total"><td>${ar}</td><td></td><td class="num">${s.byArea[ar].pct != null ? s.byArea[ar].pct + "%" : "—"}</td><td></td></tr>`).join("")}
    </table></div>
    <h3>Findings</h3>
    ${findings.length ? findings.map((f) => `<div class="finding">
      <div class="f-top"><span class="ans ${f.e.answer || ""}">${label[f.e.answer] || "Not answered"}</span> <span class="muted small">${esc(f.sec.title)} · ${KIND_LABEL[f.q.kind]}${f.q.critical ? " · Critical" : ""}</span></div>
      <p><strong>${esc(f.q.q)}</strong></p>
      <p class="muted small">${esc(f.q.ref)}</p>
      ${f.e.note ? `<p>${esc(f.e.note)}</p>` : ""}
      ${f.photos.length ? `<div class="r-photos">${f.photos.map((p) => `<img src="${photoUrl(p.blob)}" alt="Photo">`).join("")}</div>` : ""}
    </div>`).join("") : '<p class="muted">No issues recorded.</p>'}
    <h3>Action plan</h3>
    <table class="r-table">
      <tr><th>Action</th><th>Owner</th><th>Due</th><th>Status</th></tr>
      ${a.actions.map((x) => `<tr><td>${esc(x.action || x.issue)}${x.finding ? `<div class="muted small">Current finding: ${esc(x.finding)}</div>` : ""}<div class="muted small">${esc(x.section)}</div></td><td>${esc(x.owner || "—")}</td><td>${fmtDate(x.due)}</td><td>${x.status === "in-progress" ? "In progress" : x.status === "done" ? "Done" : "Open"}</td></tr>`).join("") || '<tr><td colspan="4" class="muted">No actions.</td></tr>'}
    </table>
    <section class="signoff">
      <div>Auditor signature<span></span></div>
      <div>Manager signature<span></span></div>
    </section>
    <p class="muted small">Guidance, not legal advice. Check the premises licence conditions and local authority advice. Question bank last reviewed ${LAST_REVIEWED}.</p>
  </main>`;
  wirePdfButtons(() => auditPdf({ audit: a, secs, score: s, photos, prev, cmp, mode: "report", h: pdfHelpers() }),
    () => `${fileSafe(a.site)}-audit-${a.date}.pdf`);
}

// ───────────── Site history ─────────────
async function history(key) {
  key = decodeURIComponent(key);
  const list = (await db.listAudits()).filter((a) => siteKey(a.site) === key)
    .sort((x, y) => x.date.localeCompare(y.date) || (x.created || 0) - (y.created || 0));
  if (!list.length) throw new Error("No audits found for that site.");
  const rows = list.map((a) => ({ a, s: scoreAudit(secsFor(a), a.answers || {}, a.nation), open: actionSummary(a.actions || []).open }));
  const pts = rows.filter((r) => r.s.pct != null);
  const W = 340, H = 170, P = 34;
  const x = (i) => (pts.length === 1 ? W / 2 : P + (i * (W - 2 * P)) / (pts.length - 1));
  // Start the axis just below the lowest score so small changes are visible.
  const lo = Math.max(0, Math.floor((Math.min(...pts.map((r) => r.s.pct), 100) - 10) / 10) * 10);
  const y = (v) => H - P - ((v - lo) / (100 - lo)) * (H - 2 * P - 14);
  const chart = pts.length ? `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="Score over time">
    ${[lo, Math.round((lo + 100) / 2), 100].map((v) => `<line x1="${P}" x2="${W - P}" y1="${y(v)}" y2="${y(v)}" class="grid"/><text x="${P - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("")}
    <polyline points="${pts.map((r, i) => `${x(i)},${y(r.s.pct)}`).join(" ")}" class="line"/>
    ${pts.map((r, i) => `<circle cx="${x(i)}" cy="${y(r.s.pct)}" r="5" class="${r.s.criticalFails.length ? "crit" : "dot"}"/><text x="${x(i)}" y="${y(r.s.pct) - 10}" text-anchor="middle" class="v">${r.s.pct}%</text><text x="${x(i)}" y="${H - 8}" text-anchor="middle">${new Date(r.a.date + "T12:00:00").toLocaleDateString("en-GB", { day: "numeric", month: "short" })}</text>`).join("")}
  </svg>` : "";
  app.innerHTML = `${header(list[0].site, "#/")}
  <main id="main" tabindex="-1">
    <section class="card"><h3>Score over time</h3>${chart}
      <p class="muted small">Each score is for what that audit covered. A red dot means a critical item wasn't met.</p></section>
    ${rows.slice().reverse().map((r) => `<a class="card audit-row" href="#/audit/${r.a.id}">
      <div><strong>${fmtDate(r.a.date)}</strong><div class="muted">${esc(scopeLabel(r.a.scope))}</div></div>
      <div class="right">${ratingBadge(r.s.rating, r.s.pct)}<div class="muted small">${r.s.answered}/${r.s.total} answered${r.open ? ` · ${r.open} open` : ""}</div></div></a>`).join("")}
  </main>`;
}

// ───────────── Library ─────────────
function library() {
  app.innerHTML = `${header("Law and guidance", "#/")}
  <main id="main" tabindex="-1">
    <p class="muted">Every check in the audit, with the law or guidance behind it. Laws apply in England and Wales unless marked. Need Scotland or Northern Ireland rules, or want to search legislation? Try <a href="https://compliance.cellardoorhospitality.co.uk/">UK hospitality law &amp; guidance</a>.</p>
    <search class="card lib-search"><label for="libFilter">Filter checks and guidance<input id="libFilter" type="search" placeholder="e.g. allergens, fire exit, cellar, under 18"></label></search>
    <div id="libList">${sections.map((s) => `<details class="card lib"><summary><strong>${esc(s.title)}</strong> <span class="muted small">${esc(s.area)} · ${s.questions.length} checks</span></summary>
      ${s.questions.map((q) => `<div class="lib-q">
        <div class="tags"><span class="tag ${q.kind}">${KIND_LABEL[q.kind]}</span>${q.critical ? '<span class="tag critical">Critical</span>' : ""}${q.nation !== "EW" ? `<span class="tag nation">${NATION[q.nation]} only</span>` : ""}</div>
        <p><strong>${esc(q.q)}</strong></p><p class="small">${esc(q.guide)}</p><p class="muted small">${esc(q.ref)}</p></div>`).join("")}
    </details>`).join("")}</div>
    <h3>Official sources</h3>
    <ul class="sources">${sources.map((x) => `<li><a href="${x.url}" target="_blank" rel="noopener">${esc(x.name)}</a></li>`).join("")}</ul>
    <p class="muted small">Last reviewed ${LAST_REVIEWED}. This is guidance, not legal advice.</p>
  </main>`;
  document.getElementById("libFilter")?.addEventListener("input", (e) => {
    const term = e.target.value.trim().toLowerCase();
    document.querySelectorAll("#libList details.lib").forEach((det) => {
      let shown = 0;
      det.querySelectorAll(".lib-q").forEach((qEl) => {
        const match = !term || qEl.textContent.toLowerCase().includes(term);
        qEl.hidden = !match;
        if (match) shown++;
      });
      det.hidden = shown === 0;
      if (term && shown > 0) det.open = true;
      else if (!term) det.open = false;
    });
  });
}

// ───────────── Backup ─────────────
function backup() {
  app.innerHTML = `${header("Backup and restore", "#/")}
  <main id="main" tabindex="-1">
    <section class="card">
      <h3>Save a backup</h3>
      <p class="muted">Audits, photos, shift cards, your P&amp;L plans, your saved GP list and your tronc team are stored only on this device. Download a backup file regularly, and use it to move everything to another device.</p>
      <button class="btn" id="exp">Download backup</button>
    </section>
    <section class="card">
      <h3>Restore from a backup</h3>
      <p class="muted">Adds the audits from a backup file. Audits with the same ID are replaced. If the backup includes shift cards, P&amp;L plans, a GP list or a tronc team, those replace the ones on this device.</p>
      <label class="btn secondary">Choose backup file<input type="file" accept="application/json,.json" id="imp" hidden></label>
    </section>
  </main>`;
  document.getElementById("exp").addEventListener("click", async () => {
    const data = await db.exportAll();
    data.tools = { gpItems: pref.get("gp-items"), gpState: pref.get("gp-state"), tronc: pref.get("tronc"), cards: pref.get("cards"), pnlPlans: pref.get("pnl-plans"), pnlLegacy: pref.get("pnl"), rota: pref.get("rota") };
    const blob = new Blob([JSON.stringify(data)], { type: "application/json" });
    const link = document.createElement("a");
    link.href = URL.createObjectURL(blob);
    link.download = `pub-audit-backup-${today()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 2000);
    pref.set("lastBackup", new Date().toISOString());
    toast(`Backup of ${data.audits.length} audit(s) downloaded`);
  });
  document.getElementById("imp").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    try {
      if (!file) return;
      let json;
      try { json = JSON.parse(await file.text()); } catch { throw new Error("That file isn't a Venue Audit backup. Choose the .json file you downloaded from this page."); }
      const n = await db.importAll(json);
      const t = json.tools && typeof json.tools === "object" ? json.tools : {};
      const keys = { gpItems: "gp-items", gpState: "gp-state", tronc: "tronc", cards: "cards", pnlPlans: "pnl-plans", rota: "rota" };
      for (const [k, name] of Object.entries(keys)) {
        if (typeof t[k] !== "string") continue;
        try { JSON.parse(t[k]); pref.set(name, t[k]); } catch { /* skip a damaged tool entry */ }
      }
      if (typeof t.pnlPlans !== "string" && typeof t.pnlLegacy === "string") {
        try { JSON.parse(t.pnlLegacy); pref.set("pnl", t.pnlLegacy); } catch { /* skip a damaged tool entry */ }
      }
      pendingToast = `Restored ${n} audit${n === 1 ? "" : "s"}`;
      location.hash = "#/";
    } catch (err) { toast(err.message); }
    finally { e.target.value = ""; }
  });
}

// Notes boxes grow to fit what's typed, so nothing is hidden.
function autogrow(t) { if (!t.offsetParent) return; t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
document.addEventListener("input", (e) => { if (e.target.tagName === "TEXTAREA") autogrow(e.target); });
window.addEventListener("hashchange", router);
router();

if ("serviceWorker" in navigator && location.protocol === "https:") {
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
