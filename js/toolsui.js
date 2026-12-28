// Tools: GP calculator and tronc calculator screens.
// Everything is saved on this device (localStorage), like the audits.
import { troncPdf } from "./pdf.js";
import { gp, priceForTarget, drinkGp, DRINK_PRESETS, VAT_DEFAULT, splitTronc, payByDeadline, DEFAULT_ROLES, TRONC_CHECKS } from "./tools.js";

const money = (n) => (n == null || isNaN(n) ? "—" : "£" + Number(n).toFixed(2));
const pct = (n) => (n == null || isNaN(n) ? "—" : `${Math.round(n * 10) / 10}%`);
const load = (pref, k, fallback) => { try { return JSON.parse(pref.get(k)) ?? fallback; } catch { return fallback; } };
const save = (pref, k, v) => pref.set(k, JSON.stringify(v));
const num = (v) => (v === "" || v == null ? "" : Number(v));

export function toolsHome(ctx) {
  const { app, header } = ctx;
  app.innerHTML = `${header("Tools", "#/")}
  <main id="main" tabindex="-1">
    <p class="muted">Quick calculators for running the pub. Like your audits, anything you save stays on this device.</p>
    <a class="card tool-row" href="#/tools/gp"><strong>GP calculator</strong><span class="muted small">Food and drinks: GP %, cash GP per serve, and the price you need to hit your target</span></a>
    <a class="card tool-row" href="#/tools/tronc"><strong>Tronc calculator</strong><span class="muted small">Split tips fairly by hours and role, with your rules written on a payout sheet you can print</span></a>
    <a class="card tool-row" href="#/tools/pnl"><strong>P&amp;L planner</strong><span class="muted small">Plan the first year of a pub, bar, restaurant or café: profit, break-even, April 2027 NLW check, cash month by month with VAT, money to open and what you take home</span></a>
    <a class="card tool-row" href="#/tools/rota"><strong>Rota legal &amp; cost checker</strong><span class="muted small">Quick single-week offline check for mandatory breaks, 11h/12h overnight rest, under-18 rules and labour % before posting</span></a>
    <p class="muted small" style="margin-top:12px">Want to build, drag-and-drop and publish a full multi-week rota against a wage target? Try <a href="https://rota.cellardoorhospitality.co.uk/" target="_blank" rel="noopener noreferrer">Workforce Planner</a>.</p>
  </main>`;
}

// ───────────── GP ─────────────
export function gpView(ctx) {
  const { app, header, esc, toast, pref } = ctx;
  const st = load(pref, "gp-state", { tab: "food", target: 70, vat: VAT_DEFAULT, food: {}, drink: { kind: "draught", unit: "gal", size: 11, serve: 1, wastage: 5 } });
  let items = load(pref, "gp-items", []);

  const render = () => {
    app.innerHTML = `${header("GP calculator", "#/tools")}
    <main id="main" tabindex="-1">
      <div class="seg" role="tablist">
        <button role="tab" class="${st.tab === "food" ? "on" : ""}" data-tab="food" aria-selected="${st.tab === "food"}">Food</button>
        <button role="tab" class="${st.tab === "drink" ? "on" : ""}" data-tab="drink" aria-selected="${st.tab === "drink"}">Drinks</button>
      </div>
      <form class="form card" id="gpForm" autocomplete="off">
        ${st.tab === "food" ? foodFields() : drinkFields()}
        <div class="row2">
          <label>Target GP %<input name="target" type="number" inputmode="decimal" step="0.5" min="0" max="99" value="${esc(st.target)}"></label>
          <label>VAT %<input name="vat" type="number" inputmode="decimal" step="0.5" min="0" value="${esc(st.vat)}"></label>
        </div>
      </form>
      <section class="card gp-out" id="gpOut" aria-live="polite"></section>
      <div class="row"><button class="btn" id="saveItem">Save to my list</button></div>
      <h3>My list</h3>
      <div id="gpList"></div>
      <p class="muted small">Selling prices include VAT and costs don't, as on supplier invoices. Assumes you're VAT registered. A guide to help with pricing, not accounting advice.</p>
    </main>`;
    wire();
    calc();
    renderList();
  };

  const foodFields = () => {
    const f = st.food;
    return `<label>Dish<input name="name" value="${esc(f.name || "")}" placeholder="e.g. Fish and chips"></label>
      <div class="row2">
        <label>Cost per portion (£)<input name="cost" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(f.cost ?? "")}" placeholder="4.10"></label>
        <label>Menu price (£)<input name="price" type="number" inputmode="decimal" step="0.05" min="0" value="${esc(f.price ?? "")}" placeholder="15.50"></label>
      </div>`;
  };

  const drinkFields = () => {
    const d = st.drink;
    const kinds = [["draught", "Draught"], ["spirit", "Spirits"], ["wine", "Wine"], ["pack", "Bottles and cans"]];
    const serves = DRINK_PRESETS.serves[d.kind] || [];
    return `<label>Drink<input name="name" value="${esc(d.name || "")}" placeholder="e.g. House lager"></label>
      <label>Type<select name="kind">${kinds.map(([k, l]) => `<option value="${k}" ${d.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      ${d.kind === "draught" ? `
        <label>Container<select name="preset"><option value="">Choose a size…</option>${DRINK_PRESETS.draught.map((p, i) => `<option value="${i}">${p.label}</option>`).join("")}</select></label>
        <div class="row2">
          <label>Size<input name="size" type="number" inputmode="decimal" step="0.1" min="0" value="${esc(d.size ?? "")}"></label>
          <label>Unit<select name="unit"><option value="gal" ${d.unit === "gal" ? "selected" : ""}>gallons</option><option value="l" ${d.unit === "l" ? "selected" : ""}>litres</option></select></label>
        </div>` : d.kind === "pack" ? `
        <label>Units per case<input name="units" type="number" inputmode="numeric" min="1" value="${esc(d.units ?? "")}" placeholder="24"></label>` : `
        <label>Bottle size (ml)<input name="size" type="number" inputmode="numeric" min="0" value="${esc(d.size ?? "")}" placeholder="${d.kind === "wine" ? 750 : 700}"></label>`}
      <div class="row2">
        <label>${d.kind === "pack" ? "Case cost (£)" : d.kind === "draught" ? "Keg or cask cost (£)" : "Bottle cost (£)"}<input name="containerCost" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(d.containerCost ?? "")}"></label>
        ${d.kind === "pack" ? "" : `<label>Serve<select name="serve">${serves.map((s) => `<option value="${s.value}" ${Number(d.serve) === Number(s.value) ? "selected" : ""}>${s.label}</option>`).join("")}</select></label>`}
      </div>
      <div class="row2">
        <label>Wastage %<input name="wastage" type="number" inputmode="decimal" step="0.5" min="0" max="50" value="${esc(d.wastage ?? 0)}"></label>
        <label>Price per serve (£)<input name="price" type="number" inputmode="decimal" step="0.05" min="0" value="${esc(d.price ?? "")}" placeholder="5.20"></label>
      </div>`;
  };

  const result = () => {
    const vat = num(st.vat) === "" ? VAT_DEFAULT : st.vat;
    if (st.tab === "food") {
      const f = st.food;
      return { name: f.name, kind: "Food", cost: Number(f.cost), price: Number(f.price), r: gp({ cost: f.cost, price: f.price, vat }), vat };
    }
    const d = st.drink;
    const r = drinkGp({ ...d, vat });
    return { name: d.name, kind: { draught: "Draught", spirit: "Spirits", wine: "Wine", pack: "Bottles and cans" }[d.kind], cost: r?.costPerServe, price: Number(d.price), r, vat };
  };

  const calc = () => {
    const out = document.getElementById("gpOut");
    const { cost, r, vat } = result();
    const target = Number(st.target);
    const tp = cost > 0 && target >= 0 && target < 100 ? priceForTarget({ cost, target, vat }) : null;
    const drinkLine = st.tab === "drink" && r?.serves ? `<p class="small muted">${Math.round(r.serves * 10) / 10} serves per ${st.drink.kind === "pack" ? "case" : "container"}${Number(st.drink.wastage) ? `, ${Math.round(r.sellable * 10) / 10} after wastage` : ""} · cost per serve <strong>${money(r.costPerServe)}</strong></p>` : "";
    if (!r || r.pct == null) {
      out.innerHTML = `${drinkLine}<p class="muted">Enter a cost and a price to see the GP.</p>${tp ? `<p>To make <strong>${target}%</strong> GP, charge <strong>${money(tp.menu)}</strong>.</p>` : ""}`;
      return;
    }
    const gap = r.pct - target;
    out.innerHTML = `${drinkLine}
      <div class="gp-big"><span class="gp-pct ${gap >= 0 ? "ok" : "low"}">${pct(r.pct)}</span><span>GP</span></div>
      <dl class="gp-dl">
        <dt>Cash GP</dt><dd>${money(r.cash)}</dd>
        <dt>Price without VAT</dt><dd>${money(r.net)}</dd>
        <dt>VAT</dt><dd>${money(r.vatAmount)}</dd>
        <dt>Cost as % of net price</dt><dd>${pct(r.costPct)}</dd>
      </dl>
      <p class="${gap >= 0 ? "" : "warn-text"}">${gap >= 0 ? `${Math.abs(Math.round(gap * 10) / 10)} points above your ${target}% target.` : `${Math.abs(Math.round(gap * 10) / 10)} points below your ${target}% target.`}
      ${tp ? ` For ${target}%, charge <strong>${money(tp.menu)}</strong>.` : ""}</p>`;
  };

  const renderList = () => {
    const el = document.getElementById("gpList");
    if (!items.length) { el.innerHTML = '<p class="muted small">Nothing saved yet. Save dishes and drinks to compare them here, lowest GP first.</p>'; return; }
    const target = Number(st.target);
    const rows = items.slice().sort((a, b) => a.pct - b.pct);
    el.innerHTML = `<div class="table-scroll"><table class="r-table gp-tbl"><thead><tr><th>Item</th><th class="num">Cost</th><th class="num">Price</th><th class="num">GP</th><th></th></tr></thead><tbody>
      ${rows.map((x) => `<tr><td>${esc(x.name || "Untitled")}<div class="muted small">${esc(x.kind)}</div></td><td class="num">${money(x.cost)}</td><td class="num">${money(x.price)}</td>
        <td class="num"><span class="${x.pct >= target ? "" : "warn-text"}">${pct(x.pct)}</span></td>
        <td class="num"><button class="link danger" data-del="${esc(x.id)}" aria-label="Remove ${esc(x.name || "item")}">Remove</button></td></tr>`).join("")}
      </tbody></table></div>`;
    el.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      items = items.filter((x) => x.id !== b.dataset.del);
      save(pref, "gp-items", items);
      renderList();
    }));
  };

  const wire = () => {
    app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { st.tab = b.dataset.tab; save(pref, "gp-state", st); render(); }));
    const form = document.getElementById("gpForm");
    form.addEventListener("input", (e) => {
      const { name, value } = e.target;
      if (name === "target" || name === "vat") st[name] = value;
      else if (name === "preset") {
        const p = DRINK_PRESETS.draught[Number(value)];
        if (p) { st.drink.size = p.size; st.drink.unit = p.unit; form.size.value = p.size; form.unit.value = p.unit; }
      } else (st.tab === "food" ? st.food : st.drink)[name] = value;
      if (name === "kind") {
        const d = st.drink;
        d.serve = DRINK_PRESETS.serves[value]?.[0]?.value ?? "";
        d.size = value === "draught" ? 11 : value === "wine" ? 750 : value === "spirit" ? 700 : "";
        d.unit = value === "draught" ? "gal" : "l";
        save(pref, "gp-state", st);
        render();
        return;
      }
      save(pref, "gp-state", st);
      calc();
      if (name === "target") renderList();
    });
    form.addEventListener("submit", (e) => e.preventDefault());
    document.getElementById("saveItem").addEventListener("click", () => {
      const { name, kind, cost, price, r } = result();
      if (!r || r.pct == null) { toast("Enter a cost and a price first"); return; }
      items.push({ id: `gp-${Date.now().toString(36)}`, name: (name || "").trim() || "Untitled", kind, cost, price, pct: r.pct });
      save(pref, "gp-items", items);
      renderList();
      toast("Saved to your list");
    });
  };

  render();
}

// ───────────── Tronc ─────────────
const blankTronc = () => ({
  from: "", to: "", card: "", cash: "", service: "", method: "weighted",
  roles: DEFAULT_ROLES.map((r) => ({ ...r })),
  people: [{ name: "", role: "bar", hours: "" }],
  checks: {},
});

export function troncView(ctx) {
  const { app, header, esc, toast, pref, fmtDate } = ctx;
  const st = Object.assign(blankTronc(), load(pref, "tronc", {}));
  const persist = () => save(pref, "tronc", st);
  const pot = () => (Number(st.card) || 0) + (Number(st.cash) || 0) + (Number(st.service) || 0);

  const render = () => {
    app.innerHTML = `${header("Tronc calculator", "#/tools")}
    <main id="main" tabindex="-1">
      <form class="form no-print" id="tForm" autocomplete="off">
        <section class="card">
          <h3>Tips to share</h3>
          <div class="row2">
            <label>From<input name="from" type="date" value="${esc(st.from)}"></label>
            <label>To<input name="to" type="date" value="${esc(st.to)}"></label>
          </div>
          <div class="row3">
            <label>Card tips (£)<input name="card" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(st.card)}"></label>
            <label>Cash tips (£)<input name="cash" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(st.cash)}"></label>
            <label>Service charge (£)<input name="service" type="number" inputmode="decimal" step="0.01" min="0" value="${esc(st.service)}"></label>
          </div>
          <p class="small">Total to share: <strong id="potTotal">${money(pot())}</strong></p>
        </section>

        <section class="card">
          <h3>Rules</h3>
          <fieldset class="plain"><legend class="small muted">How is it split?</legend>
            <label class="inline"><input type="radio" name="method" value="weighted" ${st.method !== "hours" ? "checked" : ""}> By hours, with role weightings</label>
            <label class="inline"><input type="radio" name="method" value="hours" ${st.method === "hours" ? "checked" : ""}> By hours only (every hour counts the same)</label>
          </fieldset>
          <div class="roles">
            <div class="role-head small muted" aria-hidden="true"><span>Role</span><span>Weighting</span><span>Included</span><span></span></div>
            ${st.roles.map((r, i) => `<div class="role-row">
              <input aria-label="Role name" data-role="${i}" name="rname" value="${esc(r.name)}">
              <label class="rw"><span class="rlbl">Weighting</span><input aria-label="Weighting for ${esc(r.name)}" data-role="${i}" name="rweight" type="number" inputmode="decimal" step="0.05" min="0" value="${esc(r.weight)}" ${st.method === "hours" ? "disabled" : ""}></label>
              <label class="inline ri"><input aria-label="Include ${esc(r.name)}" data-role="${i}" name="rinc" type="checkbox" ${r.included !== false ? "checked" : ""}> <span class="rlbl">Included</span></label>
              <button type="button" class="link danger del" data-delrole="${i}" aria-label="Remove role ${esc(r.name)}">✕</button></div>`).join("")}
          </div>
          <button type="button" class="link" id="addRole">+ Add a role</button>
          <p class="muted small">A weighting of 1.2 means an hour in that role earns 20% more than an hour at 1.0. Untick a role to leave it out of the share.</p>
        </section>

        <section class="card">
          <h3>Who worked</h3>
          <div class="people">
            ${st.people.map((p, i) => `<div class="person">
              <input aria-label="Name" data-p="${i}" name="pname" value="${esc(p.name)}" placeholder="Name">
              <select aria-label="Role" data-p="${i}" name="prole">${st.roles.map((r) => `<option value="${esc(r.id)}" ${p.role === r.id ? "selected" : ""}>${esc(r.name)}</option>`).join("")}</select>
              <input aria-label="Hours" data-p="${i}" name="phours" type="number" inputmode="decimal" step="0.25" min="0" value="${esc(p.hours)}" placeholder="Hours">
              <label class="inline small" title="Include in this share"><input data-p="${i}" name="pinc" type="checkbox" ${p.included !== false ? "checked" : ""}> In</label>
              <button type="button" class="link danger" data-delp="${i}" aria-label="Remove ${esc(p.name || "person")}">✕</button>
            </div>`).join("")}
          </div>
          <div class="row"><button type="button" class="btn secondary" id="addP">+ Add a person</button>
          <button type="button" class="link" id="newPeriod">Start a new period</button></div>
          <p class="muted small">"Start a new period" clears the amounts and hours but keeps your team and rules.</p>
        </section>
      </form>

      <section class="card tronc-sheet" id="sheet" aria-live="polite"></section>
      ${ctx.pdfButtons("Download payout sheet PDF")}

      <section class="card no-print">
        <h3>Tipping law checklist</h3>
        <p class="small muted">In Great Britain (England, Wales and Scotland), the Employment (Allocation of Tips) Act 2023 (inserting ERA 1996, s.27C–27Y) remains current law before 1 January 2027 for <strong>qualifying tips</strong>: <strong>employer-received tips</strong> (received by the employer, an associated person, or under a payment arrangement with the employer, such as card tips and service charges); and <strong>worker-received tips</strong> that are either subject to the employer's (or an associated person's) control or significant influence over allocation, or connected with another qualifying worker-received tip subject to that control or significant influence (both at the same place of business, with the linked tip paid later in the same week or in the following week). A direct cash tip with no employer control or significant influence over allocation, and not linked to another controlled worker-received tip at the same place of business paid earlier that week or in the previous week, is not a qualifying tip. A written tipping policy applies where qualifying tips are paid or attributable at the place of business on more than an occasional and exceptional basis (s.27I).</p>
        <ul class="checks">${TRONC_CHECKS.map((c) => `<li><label class="inline"><input type="checkbox" data-check="${c.id}" ${st.checks[c.id] ? "checked" : ""}> ${esc(c.text)}</label></li>`).join("")}</ul>
        <p class="small muted"><strong>Appointed changes from 1 January 2027 (Great Britain):</strong> Section 14 of the Employment Rights Act 2025 commences on 1 January 2027 (not yet in force before that date). Where a written tipping policy is required, an existing policy does not automatically need replacing on 1 January 2027: the first three-year review runs from the first day the original policy was made available (for example, 1 October 2024 → complete by 30 September 2027), and later reviews within three years of the previous review's completion. Employers must consult the recognised independent trade union or authorised worker representatives — or affected workers if none — and make an anonymised summary of views available to all workers at the location.</p>
        <p class="small muted"><strong>Revised Code transition (SI 2026/1311, regs 2 &amp; 3):</strong> For workplaces without a written-policy duty, the revised statutory Code applies from 1 January 2027. Where a written policy is required, specified consultation and review provisions start with consultation or review, and the remaining provisions take effect when the employer makes the final first, amended, or reviewed-unchanged policy available to workers (internal adoption alone is not sufficient); the earlier 2024 Code continues to the extent not superseded. <strong>Northern Ireland</strong> is outside this Great Britain tipping regime — seek local guidance.</p>
        <p class="small">Official sources: <a href="https://www.gov.uk/government/publications/distributing-tips-fairly-statutory-code-of-practice" target="_blank" rel="noopener noreferrer">Earlier 2024 Code (marked withdrawn from 23 Dec 2026; saved where not superseded)</a> · <a href="https://www.gov.uk/government/publications/fair-and-transparent-distribution-of-tips-revised-statutory-code-of-practice" target="_blank" rel="noopener noreferrer">Revised statutory Code (GOV.UK)</a> · <a href="https://www.legislation.gov.uk/ukpga/1996/18/section/27C" target="_blank" rel="noopener noreferrer">ERA 1996, s.27C</a> · <a href="https://www.legislation.gov.uk/ukpga/1996/18/section/27I" target="_blank" rel="noopener noreferrer">ERA 1996, s.27I</a> · <a href="https://www.legislation.gov.uk/ukpga/2025/36/section/14" target="_blank" rel="noopener noreferrer">Employment Rights Act 2025, s.14</a> · <a href="https://www.legislation.gov.uk/uksi/2026/1293/regulation/4/made" target="_blank" rel="noopener noreferrer">SI 2026/1293, reg. 4</a> · <a href="https://www.legislation.gov.uk/uksi/2026/1311/made" target="_blank" rel="noopener noreferrer">SI 2026/1311</a> · <a href="https://www.acas.org.uk/tips-and-service-charges/january-2027-law-changes" target="_blank" rel="noopener noreferrer">Acas January 2027 guidance</a>.</p>
      </section>
      <p class="muted small no-print">A calculator to help you share tips fairly and show your working. It isn't tax, payroll or legal advice: how tips are taxed (and whether National Insurance is due) depends on how your tronc is run, so check with HMRC or your accountant.</p>
    </main>`;
    wire();
    sheet();
  };

  const sheet = () => {
    const el = document.getElementById("sheet");
    const total = pot();
    const r = splitTronc({ pot: total, people: st.people, roles: st.roles, method: st.method });
    document.getElementById("potTotal") && (document.getElementById("potTotal").textContent = money(total));
    const payBy = payByDeadline(st.from, st.to);
    const incRoles = st.roles.filter((x) => x.included !== false);
    const excRoles = st.roles.filter((x) => x.included === false);
    const rules = st.method === "hours"
      ? "Shared by hours worked. Every hour counts the same."
      : `Shared by hours worked × role weighting: ${incRoles.map((x) => `${esc(x.name)} ${Number(x.weight)}`).join(", ") || "none"}.`;
    const paid = r.rows.filter((x) => x.pay > 0);
    el.innerHTML = `<div class="r-brand sheet-head"><strong>Tronc payout sheet</strong></div>
      <p>${st.from || st.to ? `${st.from ? fmtDate(st.from) : "…"} to ${st.to ? fmtDate(st.to) : "…"}` : "Period not set"}
        · Total <strong>${money(total)}</strong>
        <span class="muted small">(card ${money(Number(st.card) || 0)}, cash ${money(Number(st.cash) || 0)}, service charge ${money(Number(st.service) || 0)})</span></p>
      <p class="small"><strong>Rules:</strong> ${rules}${excRoles.length ? ` Not included: ${excRoles.map((x) => esc(x.name)).join(", ")}.` : ""}</p>
      ${r.points > 0 && total > 0 ? `<div class="table-scroll"><table class="r-table tronc-table"><thead><tr><th>Name</th><th>Role</th><th class="num">Hours</th><th class="num">Share</th><th class="num">Pay</th><th class="num">Per hour</th></tr></thead><tbody>
        ${r.rows.map((x) => `<tr class="${x.points ? "" : "muted"}"><td>${esc(x.name)}</td><td>${esc(x.role)}</td><td class="num">${x.hours}</td><td class="num">${x.points ? pct(x.pct) : "Not included"}</td><td class="num">${money(x.pay)}</td><td class="num">${x.perHour ? money(x.perHour) : "—"}</td></tr>`).join("")}
        <tr class="total"><td>Total</td><td></td><td class="num">${r.rows.reduce((t, x) => t + (x.points ? x.hours : 0), 0)}</td><td class="num">100%</td><td class="num">${money(paid.reduce((t, x) => t + x.pay, 0))}</td><td></td></tr>
        </tbody></table></div>
        <p class="small muted">Rounded to the penny. Payouts always add up to the total.</p>`
        : '<p class="muted">Add the tips and at least one person with hours to see the split.</p>'}
      ${payBy.date ? `<p class="small"><strong>Pay by ${fmtDate(payBy.date)}</strong> ${payBy.spansMonths && payBy.laterDate ? `(for tips from the earlier month; by ${fmtDate(payBy.laterDate)} for the later month).` : "(the end of the month after the tips were received)."}</p>` : ""}
      <div class="sign"><span>Prepared by ____________________</span><span>Date __________</span><span>Checked by ____________________</span></div>`;
  };

  const wire = () => {
    const form = document.getElementById("tForm");
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", (e) => {
      const t = e.target, n = t.name;
      if (["from", "to", "card", "cash", "service"].includes(n)) st[n] = t.value;
      else if (n === "method") { st.method = t.value; persist(); render(); return; }
      else if (n === "rname") st.roles[t.dataset.role].name = t.value;
      else if (n === "rweight") st.roles[t.dataset.role].weight = t.value;
      else if (n === "rinc") st.roles[t.dataset.role].included = t.checked;
      else if (n === "pname") st.people[t.dataset.p].name = t.value;
      else if (n === "prole") st.people[t.dataset.p].role = t.value;
      else if (n === "phours") st.people[t.dataset.p].hours = t.value;
      else if (n === "pinc") st.people[t.dataset.p].included = t.checked;
      persist();
      sheet();
    });
    // Role names show in each person's role list, so redraw once a name is finished.
    form.querySelectorAll("input[name=rname]").forEach((i) => i.addEventListener("change", () => render()));
    document.getElementById("addRole").addEventListener("click", () => {
      st.roles.push({ id: `role-${Date.now().toString(36)}`, name: "New role", weight: 1, included: true });
      persist(); render();
    });
    app.querySelectorAll("[data-delrole]").forEach((b) => b.addEventListener("click", () => {
      const i = Number(b.dataset.delrole);
      if (st.people.some((p) => p.role === st.roles[i].id)) { toast("Someone has this role. Change their role first."); return; }
      st.roles.splice(i, 1); persist(); render();
    }));
    document.getElementById("addP").addEventListener("click", () => {
      st.people.push({ name: "", role: st.roles[0]?.id || "", hours: "" });
      persist(); render();
      app.querySelectorAll("input[name=pname]")[st.people.length - 1]?.focus();
    });
    app.querySelectorAll("[data-delp]").forEach((b) => b.addEventListener("click", () => {
      st.people.splice(Number(b.dataset.delp), 1); persist(); render();
    }));
    document.getElementById("newPeriod").addEventListener("click", () => {
      Object.assign(st, { from: "", to: "", card: "", cash: "", service: "" });
      st.people.forEach((p) => { p.hours = ""; p.included = true; });
      persist(); render(); toast("Ready for a new period");
    });
    app.querySelectorAll("[data-check]").forEach((c) => c.addEventListener("change", () => { st.checks[c.dataset.check] = c.checked; persist(); }));
    ctx.wirePdfButtons(
      () => troncPdf({ st, result: splitTronc({ pot: pot(), people: st.people, roles: st.roles, method: st.method }), payBy: payByDeadline(st.from, st.to), h: { fmtDate } }),
      () => `tronc-${st.to || st.from || new Date().toISOString().slice(0, 10)}.pdf`);
  };

  render();
}
