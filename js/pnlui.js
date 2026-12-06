// P&L planner screens. Plans are saved on this device only (localStorage "pnl-plans").
import { RATES, SOURCES, PERIODS, MONTHS, DEALS, SEASONS, COST_GROUPS, TEMPLATES, NLW_2027, nlw2027Impact, examplePlan, blankPlan, upgrade, pnl, breakEven, sensitivity, GP_STEPS, months, cashMonths, cashWeeks, moneyNeeded, takeHome, startupTotal, money0 } from "./pnl.js";
import { pnlPdf } from "./pdf.js";

const pct1 = (x) => (Number.isFinite(x) ? `${(Math.round(x * 10) / 10).toFixed(1)}%` : "—");
const signed = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x);
const kShort = (x) => (Math.abs(x) < 10000 ? money0(x) : `${x < 0 ? "−" : ""}£${(Math.abs(x) / 1000).toFixed(1)}k`);
const uid = (p) => `${p}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const TABS = [["plan", "Plan"], ["pnl", "Profit"], ["year", "Year"], ["cash", "Cash"], ["home", "Take-home"]];

function loadStore(pref) {
  let s = null;
  try { s = JSON.parse(pref.get("pnl-plans")); } catch { /* fresh */ }
  if (!s || !s.plans) {
    s = { current: null, plans: {} };
    try { const old = JSON.parse(pref.get("pnl")); if (old) { const p = upgrade(old); s.plans[p.id] = p; s.current = p.id; } } catch { /* none */ }
  }
  for (const id of Object.keys(s.plans)) s.plans[id] = upgrade(s.plans[id]);
  if (!s.plans[s.current]) s.current = Object.keys(s.plans)[0] || null;
  return s;
}

export function pnlView(ctx) {
  const { app, header, esc, toast, pref } = ctx;
  const store = loadStore(pref);
  let tab = sessionStorage.getItem("pnl-tab") || "plan";
  let cashView = sessionStorage.getItem("pnl-cash") || "months";
  let choosing = !store.current;
  const plan = () => store.plans[store.current];
  const persist = () => pref.set("pnl-plans", JSON.stringify(store));

  const num = (k, value, label, { unit = "", hint = "", step = "1", min = "0", max = "" } = {}) =>
    `<label>${label}${unit ? ` <span class="unit">${unit}</span>` : ""}<input data-k="${k}" type="number" inputmode="decimal" step="${step}" ${min !== "" ? `min="${min}"` : ""} ${max ? `max="${max}"` : ""} value="${esc(value ?? "")}">${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
  const sel = (k, value, opts, aria) => `<select data-k="${k}" aria-label="${esc(aria)}">${Object.entries(opts).map(([v, t]) => `<option value="${v}" ${String(value) === String(v) ? "selected" : ""}>${t}</option>`).join("")}</select>`;
  const chk = (k, on, label) => `<label class="inline"><input type="checkbox" data-k="${k}" ${on ? "checked" : ""}> ${label}</label>`;
  const removeBtn = (path, what) => `<button type="button" class="link danger" data-del="${path}" aria-label="Remove ${esc(what)}">Remove</button>`;

  // ───────────── Shell ─────────────
  const render = () => {
    const p = plan();
    app.innerHTML = `${header("P&L planner", "#/tools")}
    <main id="main" tabindex="-1" class="pnl">
      ${choosing || !p ? chooser() : `
      ${planBar()}
      <section class="pnl-summary" id="summary" aria-live="polite"></section>
      <div class="seg pnl-tabs" role="tablist">${TABS.map(([k, v]) => `<button role="tab" data-tab="${k}" class="${tab === k ? "on" : ""}" aria-selected="${tab === k}">${v}</button>`).join("")}</div>
      <div id="tabBody">${{ plan: planTab, pnl: pnlTab, year: yearTab, cash: cashTab, home: homeTab }[tab]()}</div>
      ${ctx.pdfButtons("Download the plan as a PDF")}
      <p class="muted small">A planning tool, not financial or tax advice. Figures are estimates from what you enter. Talk to an accountant before you sign a lease, tenancy or agreement. Tax rates are for ${RATES.year}, checked ${RATES.checked}.</p>`}
    </main>`;
    wire();
    if (!choosing && p) { summary(); draw(); }
  };

  const draw = () => ({ plan: drawPlanOut, pnl: drawPnl, year: drawYear, cash: drawCash, home: drawHome }[tab]?.());

  // ───────────── Choosing a template ─────────────
  const chooser = () => `<section class="card pnl-intro">
      <h2>Plan a business's first year</h2>
      <p>Work out what it needs to take to cover its costs, how the cash holds up month by month with VAT, how much money you need to open, and what's left for you.</p>
      <p class="small">For pubs, bars, restaurants and cafés: on a lease, a tenancy, rent based on sales, or a partnership or franchise deal. Everything stays on this phone.</p>
    </section>
    <h3>Start from…</h3>
    <div class="tpl-grid">${Object.entries(TEMPLATES).map(([k, t]) => `<button type="button" class="tpl" data-tpl="${k}"><strong>${t.label}</strong><span>${t.sales.map((s) => s.label).slice(0, 3).join(", ")}${t.sales.length > 3 ? "…" : ""}</span></button>`).join("")}</div>
    <fieldset class="plain tpl-mode"><legend class="small muted">Fill it with</legend>
      <label class="inline"><input type="radio" name="tplmode" value="example" checked> Example figures I can change</label>
      <label class="inline"><input type="radio" name="tplmode" value="blank"> Blank, ready for my own figures</label>
    </fieldset>
    <p class="small muted">Each template sets up sales lines, staff roles and costs to suit. The example figures are made up. You can rename, add or remove anything afterwards.</p>
    ${store.current ? '<p class="center"><button type="button" class="link" id="cancelNew">Back to my plan</button></p>' : ""}`;

  const planBar = () => `<div class="plan-bar">
      <label class="sr" for="planPick">Plan</label>
      <select id="planPick">${Object.keys(store.plans).map((id) => `<option value="${id}" ${id === store.current ? "selected" : ""}>${esc(store.plans[id].name || "Untitled plan")}</option>`).join("")}</select>
      <button type="button" class="link" id="newPlan">New</button>
      <button type="button" class="link" id="copyPlan">Copy</button>
      <button type="button" class="link danger" id="delPlan">Delete</button>
    </div>`;

  // ───────────── Summary strip ─────────────
  const summary = () => {
    const p = plan(), s = pnl(p), be = breakEven(p), mn = moneyNeeded(p);
    const el = document.getElementById("summary"); if (!el) return;
    const weekly = s.salesTotal / s.weeks;
    el.innerHTML = `
      <div class="stat big ${s.profit >= 0 ? "pos" : "neg"}"><span class="lbl">Profit in a normal year</span><strong>${money0(s.profit)}</strong><span class="sub">${money0(s.profit / s.weeks)} a week · ${pct1(s.pct(s.profit))} of sales</span></div>
      <div class="stat"><span class="lbl">Break-even</span><strong>${be == null ? "—" : money0(be)}</strong><span class="sub">${be == null ? "Costs can't be covered" : `sales a week · ${be <= weekly ? `${money0(weekly - be)} above` : `${money0(be - weekly)} short`}`}</span></div>
      <div class="stat ${mn.short ? "warn" : ""}"><span class="lbl">Money to open</span><strong>${money0(mn.total)}</strong><span class="sub">${mn.short ? `${money0(mn.short)} more than you have` : `you have ${money0(mn.have)}`}</span></div>`;
  };

  // ───────────── Plan tab ─────────────
  const planTab = () => {
    const p = plan(), d = p.deal, share = d.type === "share", stock = !share || d.stockBy === "you";
    const salesRows = p.sales.map((l, i) => `<div class="line-card">
        <div class="line-top"><input class="line-name" data-k="sales.${i}.label" value="${esc(l.label)}" aria-label="Name of this sales line" placeholder="e.g. Draught beer">${removeBtn(`sales.${i}`, l.label || "this line")}</div>
        <div class="row4">
          ${num(`sales.${i}.weekly`, l.weekly, "Sales", { unit: "£ a week" })}
          ${num(`sales.${i}.gp`, l.gp, "GP", { unit: "%", step: "0.5", max: "100" })}
          ${p.vatRegistered ? `<label>VAT on sales ${sel(`sales.${i}.vat`, l.vat, { 20: "20%", 5: "5%", 0: "0% or exempt" }, `VAT on ${l.label} sales`)}</label>
          <label>VAT on stock ${sel(`sales.${i}.costVat`, l.costVat, { 20: "20%", 5: "5%", 0: "0%" }, `VAT on ${l.label} purchases`)}</label>` : ""}
        </div></div>`).join("");
    const staffRows = p.staff.lines.map((l, i) => `<div class="line-card">
        <div class="line-top"><input class="line-name" data-k="staff.lines.${i}.role" value="${esc(l.role)}" aria-label="Role" placeholder="e.g. Bar team">${removeBtn(`staff.lines.${i}`, l.role || "this role")}</div>
        <div class="row3">${num(`staff.lines.${i}.hours`, l.hours, "Hours", { unit: "a week", step: "0.5" })}${num(`staff.lines.${i}.rate`, l.rate, "Pay", { unit: "£/hour", step: "0.01" })}${num(`staff.lines.${i}.people`, l.people, "People")}</div>
      </div>`).join("");
    const costRows = COST_GROUPS.map(([g, title]) => {
      const rows = p.costs.map((c, i) => (c.group !== g ? "" : `<div class="cost-row">
          <div class="line-top"><input class="line-name" data-k="costs.${i}.label" value="${esc(c.label)}" aria-label="Name of this cost" placeholder="What is it?">${removeBtn(`costs.${i}`, c.label || "this cost")}</div>
          <div class="cost-in"><span class="pre">£</span><input data-k="costs.${i}.amount" type="number" inputmode="decimal" step="1" min="0" value="${esc(c.amount ?? "")}" aria-label="${esc(c.label)} amount">${sel(`costs.${i}.per`, c.per, PERIODS, `How often for ${c.label}`)}</div>
          ${p.vatRegistered || share ? `<div class="cost-flags">${p.vatRegistered ? chk(`costs.${i}.vat`, c.vat, "Has VAT") : ""}${share ? `<label class="inline"><input type="checkbox" data-payer="${i}" ${c.payer === "company" ? "checked" : ""}> The company pays it</label>` : ""}</div>` : ""}
          ${c.help ? `<span class="hint">${esc(c.help)}</span>` : ""}</div>`)).join("");
      return `<h4>${title}</h4>${rows || '<p class="hint">Nothing here yet.</p>'}<button type="button" class="link small" data-add="costs" data-group="${g}">+ Add a cost here</button>`;
    }).join("");
    const startRows = p.startup.map((x, i) => `<div class="cost-row"><div class="line-top"><input class="line-name" data-k="startup.${i}.label" value="${esc(x.label)}" aria-label="Start-up cost" placeholder="What is it?">${removeBtn(`startup.${i}`, x.label || "this item")}</div>
      <div class="cost-in one"><span class="pre">£</span><input data-k="startup.${i}.amount" type="number" inputmode="decimal" step="1" min="0" value="${esc(x.amount ?? "")}" aria-label="${esc(x.label)} amount"></div></div>`).join("");
    const dealHelp = {
      fixed: "A lease or tenancy with a set rent, tied or free of tie. If you own the building, set rent to £0 and put the mortgage in as a loan.",
      turnover: "Rent is a percentage of your sales, usually with a minimum.",
      share: "You keep a share of the takings and the company covers some costs, often stock and some bills.",
    };

    return `<form class="form" id="planForm" autocomplete="off">
      <section class="card">
        <h3><span class="num-badge">1</span> The business</h3>
        <label>Name of the plan<input data-k="name" value="${esc(p.name)}" placeholder="e.g. The Red Lion, year 1"></label>
        <p class="small">Started from: <strong>${esc(TEMPLATES[p.type]?.label || "Custom")}</strong> · <button type="button" class="link" id="newPlan2">Start a different kind of plan</button></p>
        <fieldset class="plain deal"><legend class="small"><strong>The deal</strong></legend>
          ${Object.entries(DEALS).map(([k, t]) => `<label class="type"><input type="radio" name="dealtype" value="${k}" ${d.type === k ? "checked" : ""}><span><strong>${t}</strong><small>${dealHelp[k]}</small></span></label>`).join("")}
        </fieldset>
        <div class="row2">
          <label>First month of trading ${sel("openMonth", p.openMonth, Object.fromEntries(MONTHS.map((m, i) => [i, m])), "First month of trading")}</label>
          ${num("weeks", p.weeks, "Weeks trading a year", { hint: "Usually 52" })}
        </div>
        ${chk("vatRegistered", p.vatRegistered, "VAT registered (required once sales pass £90,000 a year)")}
      </section>

      <section class="card">
        <h3><span class="num-badge">2</span> Sales</h3>
        <p class="small">A normal week, <strong>without VAT</strong>, split however suits you: by product, area, rooms or events. Till reports usually include VAT: divide by 1.2 to take it off. GP is the % left after the cost of what you sold.</p>
        ${salesRows}
        <button type="button" class="btn secondary small-btn" data-add="sales">+ Add a sales line</button>
        <p class="small" id="salesYear"></p>
        ${p.vatRegistered ? `<details><summary>Which VAT rates?</summary><p>Most hospitality sales are 20%. Some cold takeaway food is 0%. Gaming machine takings are exempt (Machine Games Duty applies instead). On purchases, most food ingredients are 0% and drinks are 20%. See GOV.UK's guide to catering and VAT.</p></details>` : ""}
        <h4>Seasons</h4>
        <p class="small">How each month compares to an average one. It moves sales between months without changing the year's total.</p>
        <div class="season-pick">${Object.entries(SEASONS).map(([k, s]) => `<button type="button" class="chip" data-season="${k}">${s.label}</button>`).join("")}</div>
        <div class="season-grid">${MONTHS.map((m, i) => `<label><span>${m}</span><input data-k="season.${i}" type="number" inputmode="numeric" step="1" min="0" value="${esc(p.season[i])}" aria-label="${m}, % of an average month"></label>`).join("")}</div>
        <p class="hint">The patterns are made-up examples. Use your own till history if you have it.</p>
      </section>

      <section class="card">
        <h3><span class="num-badge">3</span> Staff</h3>
        ${share ? `<label>Who pays the staff? ${sel("deal.staffBy", d.staffBy, { you: "I do", company: "The company does" }, "Who pays the staff")}</label>` : ""}
        <p class="small">Plan by hours, not a wage percentage: the rota is what you pay for. Leave out the owners; you're paid from the profit. National Living Wage is £12.71 an hour (21+).</p>
        ${staffRows}
        <button type="button" class="btn secondary small-btn" data-add="staff">+ Add a role</button>
        <fieldset class="plain">
          ${chk("staff.holiday", p.staff.holiday, "Add holiday pay (5.6 weeks a year, 12.07% on top)")}
          ${chk("staff.pension", p.staff.pension, "Add 3% workplace pension for staff earning £10,000+")}
          ${chk("staff.ea", p.staff.ea, "Claim Employment Allowance (up to £10,500 off employer NI)")}
        </fieldset>
        <div class="staff-out" id="staffOut"></div>
        <div class="nlw-box" id="nlwOut" aria-live="polite"></div>
      </section>

      <section class="card">
        <h3><span class="num-badge">4</span> Running costs</h3>
        <p class="small">Enter each bill the way you get it. Rename, remove or add anything.${share ? " Tick the ones the company pays under your agreement." : ""}</p>
        ${costRows}
        ${share ? "" : `<div class="row2 card-fee">${num("card", p.card, "Card and bank charges", { unit: "% of sales", step: "0.1", hint: "Usually 1–2%" })}</div>`}
      </section>

      <section class="card">
        <h3><span class="num-badge">5</span> ${share ? "The agreement" : "Rent"}</h3>
        ${d.type === "fixed" ? `
          <div class="cost-in rent-in"><label class="cost-label" for="rentAmt">Rent</label><span class="pre">£</span><input id="rentAmt" data-k="deal.rent" type="number" inputmode="decimal" step="1" min="0" value="${esc(d.rent ?? "")}">${sel("deal.rentPer", d.rentPer, PERIODS, "Rent period")}</div>
          <label>Rent is paid ${sel("deal.rentPay", d.rentPay, { quarter: "Quarterly in advance", month: "Monthly in advance", week: "Weekly" }, "How rent is paid")}<span class="hint">Most pub leases and tenancies are quarterly in advance. It changes the cash, not the profit.</span></label>`
        : d.type === "turnover" ? `<div class="row2">${num("deal.pct", d.pct, "Rent", { unit: "% of sales", step: "0.5" })}${num("deal.base", d.base, "Minimum rent", { unit: "£ a year", hint: "0 if there isn't one" })}</div>`
        : `<div class="row2">${num("deal.share", d.share, "Your share of the takings", { unit: "% of sales", step: "0.5", hint: "Without VAT" })}<label>Who buys the stock? ${sel("deal.stockBy", d.stockBy, { company: "The company", you: "I do" }, "Who buys the stock")}</label></div>
          <div class="cost-in rent-in"><label class="cost-label" for="feeAmt">Fixed fee</label><span class="pre">£</span><input id="feeAmt" data-k="deal.fee" type="number" inputmode="decimal" step="1" min="0" value="${esc(d.fee ?? "")}">${sel("deal.feePer", d.feePer, PERIODS, "Fee period")}</div>
          <p class="hint">Any fixed fee you pay the company. Agreements vary a lot: read yours for who pays what, then set it up here.</p>`}
        ${!share && p.vatRegistered ? chk("deal.rentVat", d.rentVat, "The landlord charges VAT on the rent") : ""}
      </section>

      <section class="card">
        <h3><span class="num-badge">6</span> Opening and money</h3>
        <p class="small">What you spend before the doors open, and where the money comes from.</p>
        ${startRows}
        <button type="button" class="link small" data-add="startup">+ Add a start-up cost</button>
        <p class="small">Start-up total: <strong id="startTotal"></strong></p>
        <div class="row2">
          ${stock ? num("cash.stock", p.cash.stock, "Opening stock", { unit: "£", hint: "Paid in the first week" }) : ""}
          ${num("funding.own", p.funding.own, "Your own money", { unit: "£" })}
          ${num("funding.loan", p.funding.loan, "Loan", { unit: "£", hint: "Or a mortgage if you're buying" })}
          ${num("funding.rate", p.funding.rate, "Interest", { unit: "% a year", step: "0.1" })}
          ${num("funding.years", p.funding.years, "Paid back over", { unit: "years" })}
        </div>
        <div id="moneyOut"></div>
        <h4>The first few weeks</h4>
        <div class="row2">
          ${num("cash.rampStart", p.cash.rampStart, "Week 1 sales", { unit: "% of normal", step: "5", max: "100" })}
          ${num("cash.rampWeeks", p.cash.rampWeeks, "Weeks to reach normal")}
          ${stock ? `${num("cash.stockWeeks", p.cash.stockWeeks, "Stock you keep", { unit: "weeks' worth", step: "0.5" })}${num("cash.credit", p.cash.credit, "Time to pay suppliers", { unit: "weeks", hint: "0 if you pay on delivery" })}` : ""}
        </div>
      </section>

      <section class="card">
        <h3><span class="num-badge">7</span> Owners</h3>
        <div class="seg" role="radiogroup" aria-label="How the business is set up">
          <button type="button" role="radio" data-structure="ltd" class="${p.owners.structure === "ltd" ? "on" : ""}" aria-checked="${p.owners.structure === "ltd"}">Limited company</button>
          <button type="button" role="radio" data-structure="sole" class="${p.owners.structure === "sole" ? "on" : ""}" aria-checked="${p.owners.structure === "sole"}">Self-employed</button>
        </div>
        <div class="row2">
          ${num("owners.count", p.owners.count, p.owners.structure === "ltd" ? "Directors taking money out" : "Partners sharing the profit", { min: "1" })}
          ${p.owners.structure === "ltd" ? `${num("owners.salary", p.owners.salary, "Salary each", { unit: "£ a year", hint: "£12,570 uses the tax-free allowance" })}${num("owners.buffer", p.owners.buffer, "Kept in the company", { unit: "£" })}${num("owners.associated", p.owners.associated, "Companies you control", { min: "1", hint: "Including this one" })}` : ""}
        </div>
      </section>
      <p class="center"><button type="button" class="btn" data-go="pnl">See the profit</button></p>
    </form>`;
  };

  const drawPlanOut = () => {
    const p = plan(), s = pnl(p), mn = moneyNeeded(p), x = s.staff;
    const so = document.getElementById("staffOut");
    if (so) so.innerHTML = !x.pay ? '<p class="muted small">Add hours and pay to see what your team costs.</p>' : `<table class="mini"><tbody>
      <tr><td>Pay for the hours</td><td class="num">${money0(x.pay)}</td></tr>
      ${x.holiday ? `<tr><td>Holiday pay</td><td class="num">${money0(x.holiday)}</td></tr>` : ""}
      <tr><td>Employer NI</td><td class="num">${money0(x.ni)}</td></tr>
      ${x.allowance ? `<tr><td>Less Employment Allowance</td><td class="num">−${money0(x.allowance)}</td></tr>` : ""}
      ${x.pension ? `<tr><td>Employer pension</td><td class="num">${money0(x.pension)}</td></tr>` : ""}
      <tr class="total"><td>Staff cost for the year</td><td class="num">${money0(x.total)}</td></tr>
      <tr><td class="muted">Real cost of an hour</td><td class="num muted">£${x.perHour.toFixed(2)}</td></tr></tbody></table>`;
    const no = document.getElementById("nlwOut");
    if (no) {
      const imp = nlw2027Impact(p);
      no.innerHTML = !x.pay ? "" : imp.affectedLines === 0
        ? `<p class="small ok-text"><strong>April 2027 check (${NLW_2027.effective}):</strong> every active role is already at or above the £${NLW_2027.adult21.toFixed(2)} adult NLW floor.</p>`
        : `<p class="small"><strong>April 2027 wage-rise stress test (£${NLW_2027.adult21.toFixed(2)} adult NLW):</strong> ${imp.affectedLines} role line${imp.affectedLines === 1 ? "" : "s"} currently sit below £${NLW_2027.adult21.toFixed(2)}. Raising them to £${NLW_2027.adult21.toFixed(2)} adds <strong>+${money0(imp.annualStaffDelta)}/year</strong> (including Employer NI, holiday &amp; pension), moving profit from ${money0(imp.currentProfit)} to <strong>${money0(imp.projectedProfit)}</strong>.</p>
           <p class="hint" style="margin-top:4px">Assumes listed hours are aged 21+ (edit individual rows for 18–20 at £${NLW_2027.age18to20.toFixed(2)} or under-18 at £${NLW_2027.under18.toFixed(2)}). <a href="${NLW_2027.source}" target="_blank" rel="noopener noreferrer">GOV.UK rate notice</a></p>
           <button type="button" class="btn secondary small-btn" id="applyNlw2027">Apply £${NLW_2027.adult21.toFixed(2)} floor to rows under £${NLW_2027.adult21.toFixed(2)}</button>`;
      document.getElementById("applyNlw2027")?.addEventListener("click", () => {
        for (const l of p.staff.lines) {
          if (Number(l.rate) > 0 && Number(l.rate) < NLW_2027.adult21) l.rate = NLW_2027.adult21;
        }
        persist();
        render();
        toast(`Applied £${NLW_2027.adult21.toFixed(2)} floor to lower-paid staff rows`);
      });
    }
    const sy = document.getElementById("salesYear");
    if (sy) sy.innerHTML = `That's <strong>${money0(s.salesTotal)}</strong> a year over ${s.weeks} weeks${s.share ? `, of which your share is <strong>${money0(s.income)}</strong>` : ""}.`;
    const st = document.getElementById("startTotal"); if (st) st.textContent = money0(startupTotal(p));
    const mo = document.getElementById("moneyOut");
    if (mo) mo.innerHTML = `<table class="mini"><tbody>
      <tr><td>Start-up costs</td><td class="num">${money0(mn.startup)}</td></tr>
      ${mn.stock ? `<tr><td>Opening stock</td><td class="num">${money0(mn.stock)}</td></tr>` : ""}
      <tr><td>Extra to get through the lowest point</td><td class="num">${money0(mn.buffer)}</td></tr>
      <tr class="total"><td>Money you need to open</td><td class="num">${money0(mn.total)}</td></tr>
      <tr><td>You have (own money and loan)</td><td class="num">${money0(mn.have)}</td></tr>
      ${s.loan.payment ? `<tr><td class="muted">Loan repayments</td><td class="num muted">${money0(s.loan.payment)} a month</td></tr>` : ""}</tbody></table>
      ${mn.short ? `<p class="alert small">The bank goes below £0 at some point in the first year. You'd need about ${money0(mn.short)} more, an agreed overdraft, or a cheaper opening. See the Cash tab.</p>` : `<p class="hint">That covers the opening and the tightest point in the first year, with ${money0(mn.low)} to spare.</p>`}`;
  };

  // ───────────── Profit tab ─────────────
  const pnlTab = () => `<section class="card"><h3>Where each £1 ${plan().deal.type === "share" ? "of your income" : "of sales"} goes</h3><div id="where"></div></section>
    <section class="card"><h3>Profit and loss in a normal year</h3><div id="pnlTable"></div><p class="hint">A full year of normal trading, without the slow start or the seasons. The Year tab shows your first year month by month.</p></section>
    <section class="card"><h3>What if?</h3>
      <p class="small">Profit for the year if sales or GP come in different to your plan. Staff hours stay the same, because the rota doesn't shrink just because it's quiet.</p>
      <div id="grid"></div>
      <p class="hint">Across: GP up or down by percentage points on every line. Down: weekly sales. The outlined box is your plan.</p></section>
    <section class="card"><h3>Before you rely on it</h3><ul class="tips">
      <li>Use quotes, not guesses, for the big costs: energy, rent, insurance, sports TV.</li>
      <li>Read the lease or agreement for rent reviews, yearly increases and who pays for repairs.</li>
      <li>Ask an accountant to look over the plan before you sign anything.</li></ul></section>`;

  const drawPnl = () => {
    const p = plan(), s = pnl(p);
    const base = (s.share ? s.income : s.salesTotal) || 1;
    const parts = [["Cost of sales", s.cogs, "cogs"], ["Staff", s.staff.total, "staff"], ["Running costs", s.running, "run"], [s.share ? "Fee" : "Rent", s.rent, "rent"], ["Loan interest", s.interest, "int"]].filter((x) => x[1] > 0);
    const left = s.profit;
    document.getElementById("where").innerHTML = s.salesTotal ? `
      <div class="bar" role="img" aria-label="${parts.map(([l, v]) => `${l} ${Math.round((v / base) * 100)}p`).join(", ")}, ${left >= 0 ? `profit ${Math.round((left / base) * 100)}p` : "a loss"}">
        ${parts.map(([, v, k]) => `<span class="seg-${k}" style="width:${Math.max(0, (v / base) * 100)}%"></span>`).join("")}${left > 0 ? `<span class="seg-profit" style="width:${(left / base) * 100}%"></span>` : ""}</div>
      <ul class="legend">${parts.map(([l, v, k]) => `<li><i class="seg-${k}"></i>${l} <strong>${Math.round((v / base) * 100)}p</strong></li>`).join("")}<li><i class="seg-profit"></i>${left >= 0 ? "Profit" : "Loss"} <strong>${left >= 0 ? "" : "−"}${Math.abs(Math.round((left / base) * 100))}p</strong></li></ul>`
      : '<p class="muted">Add your sales on the Plan tab.</p>';
    const row = (label, v, cls = "", ind = false) => `<tr class="${cls}"><td>${ind ? '<span class="ind"></span>' : ""}${esc(label)}</td><td class="num">${money0(v)}</td><td class="num wk">${money0(v / s.weeks)}</td><td class="num">${pct1(s.pct(v))}</td></tr>`;
    const costRows = COST_GROUPS.map(([g]) => s.costs.filter((c) => c.group === g && c.value).map((c) => row(c.label || "Unnamed cost", c.value, "", true)).join("")).join("");
    document.getElementById("pnlTable").innerHTML = `<div class="table-scroll"><table class="r-table pnl-table">
      <thead><tr><th></th><th class="num">Year</th><th class="num wk">Week</th><th class="num">% sales</th></tr></thead><tbody>
      ${s.lines.map((l) => row(l.label || "Sales", l.sales, "", true)).join("")}
      ${row("Sales (without VAT)", s.salesTotal, "sub")}
      ${s.share ? row(`Your share (${Number(p.deal.share) || 0}%)`, s.income, "sub") : ""}
      ${s.cogs ? s.lines.filter((l) => l.cost).map((l) => row(`Cost of ${(l.label || "sales").toLowerCase()}`, l.cost, "", true)).join("") : ""}
      ${row("Gross profit", s.gross, "sub")}
      ${s.staff.total ? row("Staff (pay, holiday, NI, pension)", s.staff.total) : ""}
      ${costRows}${s.card ? row("Card and bank charges", s.card, "", true) : ""}
      ${row(s.share ? "Profit before the fee" : "Profit before rent", s.beforeRent, "sub")}
      ${s.rent ? row(s.share ? "Fee to the company" : p.deal.type === "turnover" ? "Rent (% of sales)" : "Rent", s.rent) : ""}
      ${s.interest ? row("Loan interest", s.interest) : ""}
      ${row("Net profit (before your own pay and tax)", s.profit, "total")}
      ${s.loan.capital ? row("Loan paid back (capital)", s.loan.capital) + row("Left after loan repayments", s.afterLoan, "total") : ""}
      </tbody></table></div>`;
    const g = sensitivity(p), max = Math.max(...g.flatMap((r) => r.cells.map((c) => Math.abs(c.profit)))) || 1, weekly = s.salesTotal / s.weeks;
    document.getElementById("grid").innerHTML = `<div class="table-scroll"><table class="heat" aria-label="Profit for the year at different sales and GP">
      <thead><tr><th scope="col"><span class="sr">Weekly sales</span></th>${GP_STEPS.map((x) => `<th scope="col">${x === 0 ? "Plan" : `${signed(x)} pts`}</th>`).join("")}</tr></thead>
      <tbody>${g.map((r) => `<tr><th scope="row">${r.sales === 0 ? "Plan" : `${signed(r.sales)}%`}<span class="sub">${money0(weekly * (1 + r.sales / 100))}</span></th>
        ${r.cells.map((c) => { const a = Math.min(1, Math.abs(c.profit) / max); return `<td class="${c.profit >= 0 ? "pos" : "neg"}${r.sales === 0 && c.gp === 0 ? " plan" : ""}" style="--a:${(0.12 + a * 0.45).toFixed(2)}"><span class="full">${money0(c.profit)}</span><span class="short">${kShort(c.profit)}</span></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  };

  // ───────────── Year tab ─────────────
  const yearTab = () => `<section class="card"><h3>Your first year, month by month</h3>
      <p class="small">With the seasons and the slow start. Staff, rent and bills are spread evenly across the months.</p><div id="yearOut"></div></section>`;

  const drawYear = () => {
    const p = plan(), m = months(p), s = pnl(p);
    const maxS = Math.max(...m.rows.map((r) => r.sales)) || 1, maxP = Math.max(...m.rows.map((r) => Math.abs(r.profit))) || 1;
    const W = 336, H = 158, bw = W / 12, zero = 112, scale = 38 / maxP;
    const best = m.rows.reduce((a, r) => (r.profit > a.profit ? r : a)), worst = m.rows.reduce((a, r) => (r.profit < a.profit ? r : a));
    document.getElementById("yearOut").innerHTML = `
      <div class="cash-head"><div><span class="lbl">First-year profit</span><strong>${money0(m.profit)}</strong><span class="sub">a normal year: ${money0(s.profit)}</span></div>
        <div><span class="lbl">First-year sales</span><strong>${money0(m.sales)}</strong><span class="sub">best ${best.label}, quietest ${worst.label}</span></div></div>
      <svg class="year-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Sales and profit by month. Best ${best.label}, quietest ${worst.label}.">
        <text class="lg" x="2" y="10">Sales</text><text class="lg" x="2" y="${zero - 44}">Profit</text>
        ${m.rows.map((r, i) => `<rect class="s" x="${(i * bw + 3).toFixed(1)}" y="${(56 - (r.sales / maxS) * 42).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${((r.sales / maxS) * 42).toFixed(1)}"/>
          <rect class="${r.profit >= 0 ? "p" : "l"}" x="${(i * bw + 3).toFixed(1)}" y="${(r.profit >= 0 ? zero - r.profit * scale : zero).toFixed(1)}" width="${(bw - 6).toFixed(1)}" height="${Math.max(1, Math.abs(r.profit) * scale).toFixed(1)}"/>
          <text x="${(i * bw + bw / 2).toFixed(1)}" y="${H - 2}">${r.label[0]}</text>`).join("")}
        <line x1="0" x2="${W}" y1="${zero}" y2="${zero}"/>
      </svg>
      <div class="table-scroll"><table class="r-table cash-table"><thead><tr><th>Month</th><th class="num">Sales</th><th class="num">Profit</th>${p.vatRegistered ? '<th class="num">VAT due</th>' : ""}</tr></thead><tbody>
      ${m.rows.map((r) => `<tr><td>${r.label}</td><td class="num">${money0(r.sales)}</td><td class="num ${r.profit < 0 ? "danger-text" : ""}">${money0(r.profit)}</td>${p.vatRegistered ? `<td class="num">${money0(r.vatNet)}</td>` : ""}</tr>`).join("")}
      <tr class="total"><td>Year</td><td class="num">${money0(m.sales)}</td><td class="num">${money0(m.profit)}</td>${p.vatRegistered ? `<td class="num">${money0(m.vatNet)}</td>` : ""}</tr></tbody></table></div>
      ${p.vatRegistered ? `<p class="hint">"VAT due" is what you collect from customers less what you pay on stock and bills. It isn't yours: it goes to HMRC every quarter (see the Cash tab).</p>` : ""}`;
  };

  // ───────────── Cash tab ─────────────
  const cashTab = () => `<div class="seg" role="tablist"><button role="tab" data-cv="months" class="${cashView === "months" ? "on" : ""}" aria-selected="${cashView === "months"}">First year by month</button><button role="tab" data-cv="weeks" class="${cashView === "weeks" ? "on" : ""}" aria-selected="${cashView === "weeks"}">First 12 weeks</button></div>
    <section class="card"><div id="cashOut"></div></section>`;

  const chart = (vals, lowIndex, label) => {
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals), span = hi - lo || 1;
    const W = 320, H = 150, pad = 5;
    const x = (i) => pad + (i / (vals.length - 1)) * (W - pad * 2), y = (v) => pad + (1 - (v - lo) / span) * (H - pad * 2);
    return `<svg class="cash-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}">
      <line class="zero" x1="${pad}" x2="${W - pad}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>
      <polyline points="${vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ")}"/>
      <circle cx="${x(lowIndex).toFixed(1)}" cy="${y(vals[lowIndex]).toFixed(1)}" r="4"/></svg>`;
  };

  const drawCash = () => {
    const p = plan(), el = document.getElementById("cashOut"), mn = moneyNeeded(p);
    if (cashView === "weeks") {
      const c = cashWeeks(p), vals = [c.opening, ...c.rows.map((r) => r.balance)];
      el.innerHTML = `<div class="cash-head ${c.low.balance < 0 ? "neg" : ""}"><div><span class="lbl">Lowest point</span><strong>${money0(c.low.balance)}</strong><span class="sub">in week ${c.low.week}</span></div>
        <div><span class="lbl">After 12 weeks (ex VAT)</span><strong>${money0(c.closing)}</strong><span class="sub">${c.owed ? `${money0(c.owed)} owed to suppliers` : "nothing owed to suppliers"}${p.vatRegistered ? ` · + ~${money0(c.vatHeld)} VAT held` : ""}</span></div></div>
        ${chart(vals, c.rows.indexOf(c.low) + 1, `Bank balance week by week, lowest ${money0(c.low.balance)} in week ${c.low.week}`)}
        <p class="hint">Starts with ${money0(c.opening)}: your money and loan, less the start-up costs. The dotted line is £0. Without VAT, to show the trading itself.${p.vatRegistered ? ` By week 12 you'll also be holding about ${money0(c.vatHeld)} of VAT for HMRC.` : ""}</p>
        <details><summary>Week by week</summary><div class="table-scroll"><table class="r-table cash-table"><thead><tr><th>Wk</th><th class="num">In</th><th class="num">Suppliers</th><th class="num">Staff</th><th class="num">Bills</th><th class="num">Rent</th><th class="num">Bank</th></tr></thead><tbody>
        ${c.rows.map((r) => `<tr><td>${r.week}</td><td class="num">${money0(r.sales)}</td><td class="num">${money0(r.supplier)}</td><td class="num">${money0(r.staff)}</td><td class="num">${money0(r.bills + r.loan)}</td><td class="num">${r.rent ? money0(r.rent) : "—"}</td><td class="num ${r.balance < 0 ? "danger-text" : ""}">${money0(r.balance)}</td></tr>`).join("")}</tbody></table></div>
        <p class="hint">"Bills" includes loan repayments.</p></details>`;
      return;
    }
    const c = cashMonths(p), vals = [c.opening, ...c.rows.map((r) => r.balance)];
    el.innerHTML = `<div class="cash-head ${c.low.balance < 0 ? "neg" : ""}"><div><span class="lbl">Lowest month end</span><strong>${money0(c.low.balance)}</strong><span class="sub">end of ${c.low.label}</span></div>
      <div><span class="lbl">After 12 months</span><strong>${money0(c.closing)}</strong><span class="sub">${p.vatRegistered && c.vatOwed > 0 ? `including ${money0(c.vatOwed)} of VAT to pay` : "at the end of the year"}</span></div></div>
      ${c.low.balance < 0 ? `<p class="alert small">You'd run out of money by the end of ${c.low.label}. You need about ${money0(mn.short)} more at the start, or an agreed overdraft.</p>` : ""}
      ${chart(vals, c.rows.indexOf(c.low) + 1, `Bank balance month by month, lowest ${money0(c.low.balance)} at the end of ${c.low.label}`)}
      <p class="hint">Month-end bank balance, VAT included. Starts with ${money0(c.opening)} after start-up costs. Within a month it can dip lower: see the first 12 weeks.</p>
      <details open><summary>Month by month</summary><div class="table-scroll"><table class="r-table cash-table"><thead><tr><th>Month</th><th class="num">In</th><th class="num">Out</th>${p.vatRegistered ? '<th class="num">VAT paid</th>' : ""}<th class="num">Bank</th></tr></thead><tbody>
      ${c.rows.map((r) => `<tr><td>${r.label}</td><td class="num">${money0(r.sales + r.vat)}</td><td class="num">${money0(r.suppliers + r.staff + r.bills + r.rent + r.loan)}</td>${p.vatRegistered ? `<td class="num">${r.vatPaid ? money0(r.vatPaid) : "—"}</td>` : ""}<td class="num ${r.balance < 0 ? "danger-text" : ""}">${money0(r.balance)}</td></tr>`).join("")}</tbody></table></div>
      ${p.vatRegistered ? '<p class="hint">"In" is takings plus the VAT you hold (collected from customers, less VAT paid on stock and bills). Each quarter\'s VAT is paid 1 month and 7 days after it ends.</p>' : ""}</details>`;
  };

  // ───────────── Take-home tab ─────────────
  const homeTab = () => `<section class="card"><h3>What's left for you</h3><p class="small">The net profit pays the owners. Change how the business is set up on the Plan tab (section 7).</p><div id="homeOut"></div></section>
    <details class="card"><summary>Rates used (${RATES.year})</summary><ul class="small">
      <li>Personal Allowance £12,570 (reduced above £100,000). Income tax 20%, 40%, 45%.</li>
      <li>Dividends: first £500 tax-free, then 10.75%, 35.75%, 39.35%.</li>
      <li>Employee NI 8% (2% above £50,270). Employer NI 15% above £5,000.</li>
      <li>Self-employed Class 4 NI 6% on profits from £12,570 to £50,270, then 2%.</li>
      <li>Corporation Tax 19% up to £50,000, 25% over £250,000, marginal relief in between.</li></ul>
      <p class="small">England, Wales and Northern Ireland income tax bands; Scotland's are different. Sources: ${SOURCES.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(", ")}.</p></details>`;

  const drawHome = () => {
    const p = plan(), t = takeHome(p), el = document.getElementById("homeOut");
    const line = (l, v, cls = "") => `<tr class="${cls}"><td>${l}</td><td class="num">${money0(v)}</td></tr>`;
    if (t.profit <= 0) { el.innerHTML = '<p class="alert small">There\'s no profit to take out yet. The "What if?" grid on the Profit tab shows what needs to change.</p>'; return; }
    const loanNote = t.loanCapital ? `<p class="hint">The loan's capital repayments (${money0(t.loanCapital)} this year) also come out of this money.</p>` : "";
    el.innerHTML = t.structure === "sole"
      ? `<div class="take"><span class="lbl">Each of you takes home</span><strong>${money0(t.each)}</strong><span class="sub">${money0(t.each / 12)} a month</span></div>
        <table class="mini"><tbody>${line("Net profit", t.profit)}${t.count > 1 ? line(`Each share (÷${t.count})`, t.share) : ""}${line("Income tax", -t.incomeTax)}${line("Class 4 National Insurance", -t.ni)}${line("Take-home each", t.each, "total")}</tbody></table>
        <p class="hint">Tax is paid through Self Assessment, with payments on account in January and July. Put some aside every week. Assumes no other income.</p>${loanNote}`
      : `<div class="take"><span class="lbl">Each director takes home</span><strong>${money0(t.each)}</strong><span class="sub">${money0(t.each / 12)} a month</span></div>
        ${t.shortfall ? '<p class="alert small">The salaries cost more than the profit. Lower them, or the company makes a loss.</p>' : ""}
        <table class="mini"><tbody>${line("Net profit", t.profit)}${line("Directors' salaries", -t.salaries)}${line("Employer NI on salaries", -t.dirNi)}${line("Profit before Corporation Tax", t.beforeCt, "sub")}${line("Corporation Tax", -t.ct)}${line("Kept in the company", -t.retained)}${line(`Dividends each (÷${t.count})`, t.dividends, "sub")}</tbody></table>
        <table class="mini"><tbody>${line("Salary", t.salary)}${line("Income tax on salary", -t.salaryTax)}${line("Employee NI", -t.eeNi)}${line("Dividends", t.dividends)}${line("Dividend tax", -t.dividendTax)}${line("Take-home each", t.each, "total")}</tbody></table>
        <p class="hint">Corporation Tax is due 9 months after the company's year end; dividend tax goes through Self Assessment. Your accountant will find the best mix of salary and dividends. Assumes no other income.</p>${loanNote}`;
  };

  // ───────────── Editing ─────────────
  const setPath = (obj, path, value) => {
    const keys = path.split(".");
    let o = obj;
    for (let i = 0; i < keys.length - 1; i++) o = o[keys[i]];
    o[keys[keys.length - 1]] = value;
  };
  const refresh = () => { persist(); summary(); draw(); };
  const go = (t) => { tab = t; sessionStorage.setItem("pnl-tab", tab); render(); window.scrollTo(0, 0); };
  const newPlan = (type, mode) => {
    const p = mode === "blank" ? blankPlan(type) : examplePlan(type);
    p.id = uid("p"); store.plans[p.id] = p; store.current = p.id; choosing = false; persist(); go("plan");
  };
  const armed = (b, label, fn) => {
    if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Tap again"; setTimeout(() => { delete b.dataset.armed; b.textContent = label; }, 4000); return; }
    fn();
  };

  const wire = () => {
    app.querySelectorAll("[data-tpl]").forEach((b) => b.addEventListener("click", () => newPlan(b.dataset.tpl, app.querySelector("input[name=tplmode]:checked")?.value)));
    document.getElementById("cancelNew")?.addEventListener("click", () => { choosing = false; render(); });
    if (choosing || !plan()) return;
    document.getElementById("planPick")?.addEventListener("change", (e) => { store.current = e.target.value; persist(); render(); });
    for (const id of ["newPlan", "newPlan2"]) document.getElementById(id)?.addEventListener("click", () => { choosing = true; render(); window.scrollTo(0, 0); });
    document.getElementById("copyPlan")?.addEventListener("click", () => {
      const c = structuredClone(plan()); c.id = uid("p"); c.name = `${c.name || "Plan"} (copy)`;
      store.plans[c.id] = c; store.current = c.id; persist(); render(); toast("Copied. Change it without touching the original.");
    });
    document.getElementById("delPlan")?.addEventListener("click", (e) => armed(e.target, "Delete", () => {
      delete store.plans[store.current]; store.current = Object.keys(store.plans)[0] || null; choosing = !store.current; persist(); render(); toast("Plan deleted");
    }));
    app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => go(b.dataset.tab)));
    app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => go(b.dataset.go)));
    app.querySelectorAll("[data-cv]").forEach((b) => b.addEventListener("click", () => { cashView = b.dataset.cv; sessionStorage.setItem("pnl-cash", cashView); render(); }));
    ctx.wirePdfButtons(
      () => { const p = plan(); return pnlPdf({ plan: p, result: pnl(p), be: breakEven(p), grid: sensitivity(p), year: months(p), cash: cashMonths(p), money: moneyNeeded(p), home: takeHome(p) }); },
      () => `${(plan()?.name || "plan").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "plan"}-pnl.pdf`);
    const form = document.getElementById("planForm");
    if (!form) return;
    form.addEventListener("submit", (e) => e.preventDefault());
    form.addEventListener("input", (e) => {
      const t = e.target;
      if (t.dataset.k) {
        setPath(plan(), t.dataset.k, t.type === "checkbox" ? t.checked : t.value);
        // These change which fields are shown.
        if (["vatRegistered", "deal.stockBy"].includes(t.dataset.k)) { persist(); render(); return; }
        if (t.dataset.k === "name") { const o = document.querySelector(`#planPick option[value="${store.current}"]`); if (o) o.textContent = t.value || "Untitled plan"; }
        refresh();
      } else if (t.dataset.payer) { plan().costs[t.dataset.payer].payer = t.checked ? "company" : "you"; refresh(); }
      else if (t.name === "dealtype") { plan().deal.type = t.value; persist(); render(); }
    });
    app.querySelectorAll("[data-season]").forEach((b) => b.addEventListener("click", () => { plan().season = [...SEASONS[b.dataset.season].m]; persist(); render(); toast(`Seasons set to "${SEASONS[b.dataset.season].label}"`); }));
    app.querySelectorAll("[data-structure]").forEach((b) => b.addEventListener("click", () => { plan().owners.structure = b.dataset.structure; persist(); render(); }));
    app.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      const keys = b.dataset.del.split(".");
      const idx = Number(keys.pop());
      let arr = plan(); for (const k of keys) arr = arr[k];
      arr.splice(idx, 1); persist(); render();
    }));
    app.querySelectorAll("[data-add]").forEach((b) => b.addEventListener("click", () => {
      const p = plan(), what = b.dataset.add;
      if (what === "sales") p.sales.push({ id: uid("s"), label: "", weekly: "", gp: 60, vat: 20, costVat: 20 });
      if (what === "staff") p.staff.lines.push({ id: uid("r"), role: "", hours: "", rate: 12.71, people: 1 });
      if (what === "costs") p.costs.push({ id: uid("c"), group: b.dataset.group || "running", label: "", amount: "", per: "month", vat: true, payer: "you" });
      if (what === "startup") p.startup.push({ id: uid("u"), label: "", amount: "" });
      persist(); render();
      const k = { sales: `sales.${p.sales.length - 1}.label`, staff: `staff.lines.${p.staff.lines.length - 1}.role`, costs: `costs.${p.costs.length - 1}.label`, startup: `startup.${p.startup.length - 1}.label` }[what];
      app.querySelector(`[data-k="${k}"]`)?.focus();
    }));
  };

  render();
}
