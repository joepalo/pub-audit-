// Shift card screens. Records are saved on this device, like everything else.
import { CARDS, SESSIONS, cardById, newRecord, cardSummary } from "./cards.js";
import { cardPdf, blankCardsPdf, weekBriefingPdf } from "./pdf.js";

const load = (pref) => { try { return JSON.parse(pref.get("cards")) || []; } catch { return []; } };
const saveAll = (pref, list) => pref.set("cards", JSON.stringify(list));
const today = () => new Date().toISOString().slice(0, 10);
const STATES = [{ key: "done", label: "Done" }, { key: "no", label: "Not done" }, { key: "na", label: "N/A" }];

export function cardsHome(ctx) {
  const { app, header, esc, fmtDate, pref } = ctx;
  const list = load(pref).sort((a, b) => b.date.localeCompare(a.date) || b.created - a.created);
  const recent = list.slice(0, 20).map((r) => {
    const c = cardById(r.card), s = cardSummary(r);
    return `<a class="card audit-row" href="#/cards/r/${esc(r.id)}">
      <div><strong>${esc(c?.title || r.card)}</strong><div class="muted small">${fmtDate(r.date)}${r.session ? ` · ${esc(r.session)}` : ""}${r.site ? ` · ${esc(r.site)}` : ""}${r.by ? ` · ${esc(r.by)}` : ""}</div></div>
      <div class="right small">${s.done}/${s.total - s.na} done${s.open.length ? `<div class="danger-text">${s.open.length} to fix</div>` : s.complete ? '<div class="muted">Complete</div>' : ""}</div></a>`;
  }).join("");
  app.innerHTML = `${header("Shift cards", "#/")}
  <main id="main" tabindex="-1">
    <p class="muted">Quick tick-lists for the moments that make a session. Anything not done becomes an action with an owner. Saved on this device.</p>
    <div class="card-grid">${CARDS.map((c) => `<a class="card tool-row" href="#/cards/new/${c.id}"><strong>${esc(c.title)}</strong><span class="muted small">${esc(c.intro)}</span></a>`).join("")}</div>
    <h3>Recent cards</h3>
    ${recent || '<p class="muted small">None yet. Pick a card above to start.</p>'}
    <h3>Paper or tablet?</h3>
    <section class="card">
      <p class="small">Download blank PDFs you can fill in on a tablet or print for the clipboard. The boxes are editable.</p>
      <div class="row2"><label>Week starting<input type="date" id="weekStart" value="${today()}"></label>
      <label>Pub name (optional)<input id="packSite" value="${esc(pref.get("cards-site") || "")}" placeholder="Shown on each page"></label></div>
      <div class="row no-print"><button class="btn" id="weekPack">Weekly briefing pack</button><button class="btn secondary" id="cardPack">All six cards</button></div>
    </section>
  </main>`;
  const run = async (btn, make, name) => {
    const was = btn.textContent; btn.disabled = true; btn.textContent = "Making PDF…";
    try { ctx.pref.set("cards-site", document.getElementById("packSite").value.trim()); await ctx.deliver(await make(), name, "download"); ctx.toast("PDF saved to your downloads"); }
    catch (e) { ctx.toast(e.message || "Couldn't make the PDF"); }
    finally { btn.disabled = false; btn.textContent = was; }
  };
  document.getElementById("weekPack").addEventListener("click", (e) => {
    const start = document.getElementById("weekStart").value || today();
    run(e.target, () => weekBriefingPdf({ start, site: document.getElementById("packSite").value.trim(), h: { fmtDate } }), `briefing-pack-${start}.pdf`);
  });
  document.getElementById("cardPack").addEventListener("click", (e) =>
    run(e.target, () => blankCardsPdf({ site: document.getElementById("packSite").value.trim() }), "shift-cards-blank.pdf"));
}

export function cardStart(ctx, cardId) {
  const { pref, uid } = ctx;
  if (!cardById(cardId)) { location.hash = "#/cards"; return; }
  const list = load(pref);
  const last = list.filter((r) => r.by || r.site).sort((a, b) => b.created - a.created)[0];
  const r = newRecord(cardId, { date: today(), site: pref.get("cards-site") || last?.site || "", by: last?.by || "", uid: uid("card") });
  // The briefing keeps yesterday's team list, so you only change who's different.
  if (cardId === "briefing") {
    const prev = list.filter((x) => x.card === "briefing").sort((a, b) => b.created - a.created)[0];
    if (prev?.team?.some((t) => t.name)) r.team = prev.team.map((t) => ({ name: t.name, shift: "", role: t.role }));
  }
  list.push(r); saveAll(pref, list);
  location.replace(`#/cards/r/${r.id}`);
}

export function cardView(ctx, id) {
  const { app, header, esc, toast, pref, fmtDate } = ctx;
  const list = load(pref);
  const r = list.find((x) => x.id === id);
  if (!r) { app.innerHTML = `${header("Shift card", "#/cards")}<main id="main" tabindex="-1"><p class="card">That card couldn't be found on this device.</p></main>`; return; }
  const c = cardById(r.card);
  let t;
  const persist = () => {
    clearTimeout(t);
    t = setTimeout(() => { const all = load(pref); const i = all.findIndex((x) => x.id === r.id); if (i >= 0) all[i] = r; else all.push(r); saveAll(pref, all); const s = document.getElementById("saveState"); if (s) s.textContent = "Saved"; }, 250);
  };

  const sheet = () => !c.sheet ? "" : `
    <section class="card">
      <h3>Today's sheet</h3>
      <label>Sales forecast (optional)<input name="forecast" value="${esc(r.forecast)}" placeholder="e.g. £2,400"></label>
      <h4 class="sub">Who's on</h4>
      <div class="team">${r.team.map((m, i) => `<div class="team-row">
        <input aria-label="Name" data-team="${i}" name="name" value="${esc(m.name)}" placeholder="Name">
        <input aria-label="Shift" data-team="${i}" name="shift" value="${esc(m.shift)}" placeholder="Shift, e.g. 12–6">
        <input aria-label="Role" data-team="${i}" name="role" value="${esc(m.role)}" placeholder="Role">
      </div>`).join("")}</div>
      <button type="button" class="link" id="addTeam">+ Add a row</button>
      <label>Bookings and things to know<textarea name="bookings" rows="3" placeholder="Groups, birthdays, access needs, regulars, deliveries">${esc(r.bookings)}</textarea></label>
      <label>Events and local trade<textarea name="events" rows="2" placeholder="Matches, quiz, offers, anything happening nearby">${esc(r.events)}</textarea></label>
      <div class="row3">
        <label>Upsell of the day<input name="upsell" value="${esc(r.upsell)}" placeholder="e.g. Pudding after mains"></label>
        <label>Target<input name="target" inputmode="numeric" value="${esc(r.target)}"></label>
        <label>Sold<input name="sold" inputmode="numeric" value="${esc(r.sold)}" placeholder="At close"></label>
      </div>
      <label>Other business and handover<textarea name="handover" rows="2">${esc(r.handover)}</textarea></label>
      <label>Handover owner<input name="handoverOwner" value="${esc(r.handoverOwner)}"></label>
    </section>`;

  const incident = () => !c.incident ? "" : `
    <section class="card">
      <h3>The incident</h3>
      <div class="row2"><label>Time<input name="time" value="${esc(r.time)}" placeholder="e.g. 19:40"></label><label>Table or guest<input name="table" value="${esc(r.table)}"></label></div>
      <label>What happened<textarea name="what" rows="3">${esc(r.what)}</textarea></label>
      <label>What we offered<textarea name="offered" rows="2">${esc(r.offered)}</textarea></label>
      <label>Cost of the fix (optional)<input name="cost" value="${esc(r.cost)}" placeholder="e.g. £14.50 refund"></label>
    </section>`;

  const item = (text, i) => {
    const st = r.checks[i] || "", a = r.actions[i] || {};
    return `<li class="ci" data-state="${st}">
      <p>${esc(text)}</p>
      <div class="answers three">${STATES.map((s) => `<button type="button" data-i="${i}" data-s="${s.key}" class="${s.key}${st === s.key ? " on" : ""}" aria-pressed="${st === s.key}">${s.label}</button>`).join("")}</div>
      ${st === "no" ? `<div class="fix">
        <label>What will fix it<input data-act="${i}" name="fix" value="${esc(a.fix || "")}"></label>
        <div class="row2"><label>Owner<input data-act="${i}" name="owner" value="${esc(a.owner || "")}"></label><label>By when<input data-act="${i}" name="by" value="${esc(a.by || "")}" placeholder="e.g. 6pm, tomorrow"></label></div>
        <label class="inline"><input type="checkbox" data-act="${i}" name="closed" ${a.closed ? "checked" : ""}> Fixed</label>
      </div>` : ""}
    </li>`;
  };

  const render = () => {
    const s = cardSummary(r);
    app.innerHTML = `${header(c.title, "#/cards")}
    <main id="main" tabindex="-1">
      <p class="muted">${esc(c.intro)}</p>
      <form class="form" id="cardForm" autocomplete="off">
        <section class="card">
          <div class="row2"><label>Date<input type="date" name="date" value="${esc(r.date)}"></label>
          <label>Session<select name="session"><option value="">Choose…</option>${SESSIONS.map((x) => `<option ${r.session === x ? "selected" : ""}>${x}</option>`).join("")}</select></label></div>
          <div class="row2"><label>Pub<input name="site" value="${esc(r.site)}"></label><label>Completed by<input name="by" value="${esc(r.by)}"></label></div>
        </section>
        ${sheet()}${incident()}
        <section class="card">
          <h3>${c.sheet ? "Cover in the briefing" : "The card"}</h3>
          <p class="small muted" id="cardProgress" aria-live="polite">${progress(s)}</p>
          <ol class="card-items">${c.items.map(item).join("")}</ol>
        </section>
      </form>
      ${ctx.pdfButtons()}
      <p><button class="link danger" id="delCard">Delete this card</button></p>
    </main>`;
    wire();
  };
  const progress = (s) => `${s.done} done · ${s.notDone.length} not done${s.open.length ? ` (${s.open.length} still to fix)` : ""} · ${s.na} N/A · ${s.total - s.answered} to go`;

  const wire = () => {
    const form = document.getElementById("cardForm");
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", (e) => {
      const el = e.target;
      if (el.dataset.team != null) r.team[el.dataset.team][el.name] = el.value;
      else if (el.dataset.act != null) { (r.actions[el.dataset.act] ||= {})[el.name] = el.type === "checkbox" ? el.checked : el.value; document.getElementById("cardProgress").textContent = progress(cardSummary(r)); }
      else if (el.name) r[el.name] = el.value;
      if (el.name === "site") pref.set("cards-site", el.value.trim());
      persist();
    });
    app.querySelectorAll(".answers button").forEach((b) => b.addEventListener("click", () => {
      const i = b.dataset.i;
      r.checks[i] = r.checks[i] === b.dataset.s ? "" : b.dataset.s;
      persist();
      const y = window.scrollY; render(); window.scrollTo(0, y);
      if (r.checks[i] === "no") app.querySelector(`input[data-act="${i}"][name=fix]`)?.focus({ preventScroll: true });
    }));
    document.getElementById("addTeam")?.addEventListener("click", () => { r.team.push({ name: "", shift: "", role: "" }); persist(); render(); });
    document.getElementById("delCard").addEventListener("click", () => {
      if (!confirm("Delete this card? This can't be undone.")) return;
      saveAll(pref, load(pref).filter((x) => x.id !== r.id));
      toast("Card deleted"); location.hash = "#/cards";
    });
    ctx.wirePdfButtons(() => cardPdf({ record: r, card: c, h: { fmtDate } }), () => `${c.short.toLowerCase().replace(/\W+/g, "-")}-${r.date}.pdf`);
  };
  render();
}
