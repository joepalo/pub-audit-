// P&L planner screen. The plan is saved on this device only (localStorage "pnl").
import { RATES, SOURCES, PERIODS, COST_GROUPS, examplePlan, blankPlan, pnl, sensitivity, SALES_STEPS, GP_STEPS, cashflow, takeHome, money0 } from "./pnl.js";
import { pnlPdf } from "./pdf.js";

const load = (pref) => { try { return JSON.parse(pref.get("pnl")); } catch { return null; } };
const pct1 = (x) => (Number.isFinite(x) ? `${(Math.round(x * 10) / 10).toFixed(1)}%` : "—");
const kShort = (x) => (Math.abs(x) < 10000 ? money0(x) : `${x < 0 ? "−" : ""}£${(Math.abs(x) / 1000).toFixed(1)}k`);
const signed = (x) => (x > 0 ? "+" : x < 0 ? "−" : "") + Math.abs(x);

const TABS = [["plan", "Your plan"], ["pnl", "Profit"], ["cash", "Cash"], ["home", "Take-home"]];

export function pnlView(ctx) {
  const { app, header, esc, toast, pref } = ctx;
  let st = load(pref);
  if (!st) st = examplePlan();
  st = Object.assign(examplePlan(), st);
  let tab = sessionStorage.getItem("pnl-tab") || "plan";
  const persist = () => pref.set("pnl", JSON.stringify(st));

  const field = (name, label, value, { step = "1", unit = "", hint = "", min = "0", max = "" } = {}) =>
    `<label>${label}${unit ? ` <span class="unit">${unit}</span>` : ""}<input name="${name}" type="number" inputmode="decimal" step="${step}" min="${min}" ${max ? `max="${max}"` : ""} value="${esc(value ?? "")}">${hint ? `<span class="hint">${hint}</span>` : ""}</label>`;
  const perSelect = (name, value, aria) => `<select name="${name}" aria-label="${esc(aria)}">${Object.entries(PERIODS).map(([k, v]) => `<option value="${k}" ${value === k ? "selected" : ""}>${v}</option>`).join("")}</select>`;

  const render = () => {
    app.innerHTML = `${header("P&L planner", "#/tools")}
    <main class="pnl">
      ${!pref.get("pnl") ? intro() : ""}
      <section class="pnl-summary" id="summary" aria-live="polite"></section>
      <div class="seg pnl-tabs" role="tablist">${TABS.map(([k, v]) => `<button role="tab" data-tab="${k}" class="${tab === k ? "on" : ""}" aria-selected="${tab === k}">${v}</button>`).join("")}</div>
      <div id="tabBody">${tab === "plan" ? planTab() : tab === "pnl" ? pnlTab() : tab === "cash" ? cashTab() : homeTab()}</div>
      ${ctx.pdfButtons("Download the plan as a PDF")}
      <p class="muted small">A planning tool, not financial or tax advice. Figures are estimates from what you enter. Talk to an accountant before you sign a lease or a tenancy. Tax rates are for ${RATES.year}, checked ${RATES.checked}.</p>
    </main>`;
    wire();
    summary();
    if (tab === "pnl") drawPnl();
    if (tab === "cash") drawCash();
    if (tab === "home") drawHome();
  };

  const intro = () => `<section class="card pnl-intro">
      <h2>Plan a pub's first year</h2>
      <p>Work out what a pub needs to take to cover its costs, what's left for you, and whether the cash holds up in the first 12 weeks. Use it before you take on a lease or tenancy, or to check how your own pub is doing.</p>
      <ol class="steps-mini">
        <li><strong>Fill in your plan:</strong> sales, GP, staff hours and running costs. Weekly figures are easiest.</li>
        <li><strong>Check the profit:</strong> see where every pound goes, and what happens if sales or GP move.</li>
        <li><strong>Check the cash:</strong> rent in advance, opening stock and a slow start can leave you short even when the profit looks fine.</li>
        <li><strong>See your take-home,</strong> as a limited company or self-employed.</li>
      </ol>
      <p class="small">It's filled in with an example pub so you can see how it works. Change any number, or start with a blank plan. Everything stays on this phone.</p>
      <div class="row"><button class="btn" id="keepExample">Use the example</button><button class="btn secondary" id="goBlank">Start blank</button></div>
    </section>`;

  // ───────────── Tab: plan ─────────────
  const planTab = () => {
    const s = pnl(st);
    const groups = COST_GROUPS.map(([g, title]) => `<h4>${title}</h4>${st.costs.map((c, i) => c.group !== g ? "" : `
        <div class="cost-row">
          ${c.custom ? `<div class="cost-label custom"><input name="costlabel" data-i="${i}" value="${esc(c.label)}" placeholder="What is it?" aria-label="Name of this cost"><button type="button" class="link danger" data-delcost="${i}" aria-label="Remove ${esc(c.label || "this cost")}">Remove</button></div>` : `<label class="cost-label" for="cost-${i}">${esc(c.label)}</label>`}
          <div class="cost-in"><span class="pre">£</span><input id="cost-${i}" name="cost" data-i="${i}" type="number" inputmode="decimal" step="1" min="0" value="${esc(c.amount ?? "")}">${perSelect("costper", c.per, `How often for ${c.label}`).replace('name="costper"', `name="costper" data-i="${i}"`)}</div>
          ${c.help ? `<span class="hint">${esc(c.help)}</span>` : ""}
        </div>`).join("")}`).join("");
    return `<form class="form" id="planForm" autocomplete="off">
      <section class="card">
        <label>Name of the plan<input name="name" value="${esc(st.name)}" placeholder="e.g. The Red Lion, year 1"></label>
      </section>

      <section class="card">
        <h3><span class="num-badge">1</span> Sales</h3>
        <p class="small">What you expect to take in a normal week, <strong>without VAT</strong>. Till reports usually include VAT: divide by 1.2 to take it off.</p>
        <div class="row3">
          ${field("s.drinks", "Drinks", st.sales.drinks, { unit: "£ a week" })}
          ${field("s.food", "Food", st.sales.food, { unit: "£ a week" })}
          ${field("s.other", "Other", st.sales.other, { unit: "£ a week", hint: "Machines, room hire, rooms" })}
        </div>
        <p class="small">That's <strong id="salesYear">${money0(s.sales.total)}</strong> a year over ${s.weeks} weeks.</p>
        <details><summary>No trading history?</summary><p>Ask the brewery or agent for the barrelage (how much beer the pub sells) and the last owner's takings. Weekly drinks sales ≈ pints a week × your average price without VAT. Start cautious: it's better to be pleasantly surprised.</p></details>
      </section>

      <section class="card">
        <h3><span class="num-badge">2</span> Gross profit (GP)</h3>
        <p class="small">The percentage of each sale left after paying for the drink or the food itself. A tied pub buying from the brewery usually makes less GP on drinks than a free house.</p>
        <div class="row2">
          ${field("g.drinks", "Drinks GP", st.gp.drinks, { unit: "%", step: "0.5", max: "100" })}
          ${field("g.food", "Food GP", st.gp.food, { unit: "%", step: "0.5", max: "100" })}
        </div>
        <p class="small">Not sure? Work out a few of your main lines with the <a href="#/tools/gp">GP calculator</a>. "Other" income has no cost of sales here.</p>
      </section>

      <section class="card">
        <h3><span class="num-badge">3</span> Staff</h3>
        <p class="small">Plan by hours, not by a wage percentage: the rota is what you actually pay for. Leave out your own hours if you're the owner. You're paid from the profit.</p>
        <div class="row3">
          ${field("st.hours", "Staff hours", st.staff.hours, { unit: "a week", step: "0.5" })}
          ${field("st.rate", "Average pay", st.staff.rate, { unit: "£ an hour", step: "0.01", hint: `National Living Wage is £12.71 (21+)` })}
          ${field("st.people", "People on payroll", st.staff.people, { unit: "", hint: "Used for NI and pension" })}
        </div>
        <fieldset class="plain">
          <label class="inline"><input type="checkbox" name="st.holiday" ${st.staff.holiday ? "checked" : ""}> Add holiday pay (5.6 weeks a year, 12.07% on top)</label>
          <label class="inline"><input type="checkbox" name="st.pension" ${st.staff.pension ? "checked" : ""}> Add 3% workplace pension for staff earning £10,000+</label>
          <label class="inline"><input type="checkbox" name="st.ea" ${st.staff.ea ? "checked" : ""}> Claim Employment Allowance (up to £10,500 off employer NI)</label>
        </fieldset>
        <div class="staff-out" id="staffOut">${staffOut(s)}</div>
        <details><summary>About employer NI and the Employment Allowance</summary><p>Employers pay 15% National Insurance on each person's pay over £5,000 a year. Most small employers can claim the Employment Allowance, which takes up to £10,500 a year off that bill. You can't claim it if a director is your only employee. This assumes everyone earns about the same; your payroll software will give exact figures.</p></details>
      </section>

      <section class="card">
        <h3><span class="num-badge">4</span> Running costs</h3>
        <p class="small">Enter each bill the way you get it: weekly, monthly or yearly. The example figures are made up, so swap in real quotes as soon as you have them.</p>
        ${groups}
        <button type="button" class="link" id="addCost">+ Add another cost</button>
        <div class="row2 card-fee">
          ${field("card", "Card and bank charges", st.card, { unit: "% of sales", step: "0.1", hint: "Usually 1–2% if most customers pay by card" })}
        </div>
      </section>

      <section class="card">
        <h3><span class="num-badge">5</span> Rent and borrowing</h3>
        <div class="cost-in rent-in"><label class="cost-label" for="rentAmt">Rent</label><span class="pre">£</span><input id="rentAmt" name="rent.amount" type="number" inputmode="decimal" step="1" min="0" value="${esc(st.rent.amount ?? "")}">${perSelect("rent.per", st.rent.per, "Rent period")}</div>
        <label>Rent is paid
          <select name="rent.pay"><option value="quarter" ${st.rent.pay === "quarter" ? "selected" : ""}>Quarterly in advance</option><option value="month" ${st.rent.pay === "month" ? "selected" : ""}>Monthly in advance</option><option value="week" ${st.rent.pay === "week" ? "selected" : ""}>Weekly</option></select>
          <span class="hint">Most pub leases and tenancies ask for rent quarterly in advance. That matters for cash, not profit.</span></label>
        <div class="cost-in"><label class="cost-label" for="loanAmt">Loan repayments</label><span class="pre">£</span><input id="loanAmt" name="loan.amount" type="number" inputmode="decimal" step="1" min="0" value="${esc(st.loan.amount ?? "")}">${perSelect("loan.per", st.loan.per, "Loan repayment period")}</div>
        <p class="hint">Repayments on money borrowed to take the pub on. They come out of the profit, so they're shown after it.</p>
      </section>
      <p class="center"><button type="button" class="btn" data-go="pnl">See the profit</button></p>
      <p class="center small"><button type="button" class="link" data-reset="example">Reset to the example</button> · <button type="button" class="link danger" data-reset="blank">Clear everything</button></p>
    </form>`;
  };

  const staffOut = (s) => {
    const x = s.staff;
    if (!x.pay) return '<p class="muted small">Add hours and pay to see what your team costs.</p>';
    return `<table class="mini"><tbody>
      <tr><td>Pay for the hours</td><td class="num">${money0(x.pay)}</td></tr>
      ${x.holiday ? `<tr><td>Holiday pay</td><td class="num">${money0(x.holiday)}</td></tr>` : ""}
      <tr><td>Employer NI</td><td class="num">${money0(x.ni)}</td></tr>
      ${x.allowance ? `<tr><td>Less Employment Allowance</td><td class="num">−${money0(x.allowance)}</td></tr>` : ""}
      ${x.pension ? `<tr><td>Employer pension</td><td class="num">${money0(x.pension)}</td></tr>` : ""}
      <tr class="total"><td>Staff cost for the year</td><td class="num">${money0(x.total)}</td></tr>
      <tr><td class="muted">Real cost of an hour</td><td class="num muted">£${x.perHour.toFixed(2)}</td></tr>
    </tbody></table>`;
  };

  // ───────────── Summary strip ─────────────
  const summary = () => {
    const s = pnl(st);
    const el = document.getElementById("summary");
    if (!el) return;
    const profitClass = s.profit >= 0 ? "pos" : "neg";
    const be = s.breakEven;
    const weekly = s.sales.total / s.weeks;
    el.innerHTML = `
      <div class="stat big ${profitClass}"><span class="lbl">Profit a year</span><strong>${money0(s.profit)}</strong><span class="sub">${money0(s.profit / s.weeks)} a week · ${pct1(s.pct(s.profit))} of sales</span></div>
      <div class="stat"><span class="lbl">Break-even</span><strong>${be == null ? "—" : money0(be)}</strong><span class="sub">${be == null ? "Costs can't be covered" : be <= weekly ? `sales a week · you're ${money0(weekly - be)} above` : `sales a week · you're ${money0(be - weekly)} short`}</span></div>
      <div class="stat"><span class="lbl">Gross profit</span><strong>${pct1(s.pct(s.gross))}</strong><span class="sub">staff ${pct1(s.pct(s.staff.total))} of sales</span></div>`;
  };

  // ───────────── Tab: profit ─────────────
  const pnlTab = () => `<section class="card"><h3>Where each £1 of sales goes</h3><div id="where"></div></section>
    <section class="card"><h3>Profit and loss for the year</h3><div id="pnlTable"></div></section>
    <section class="card"><h3>What if?</h3>
      <p class="small">Profit for the year if sales or GP come in different to your plan. Staff hours stay the same, because the rota doesn't shrink just because it's quiet.</p>
      <div id="grid"></div>
      <p class="hint">Across: GP up or down by percentage points (on both drinks and food). Down: weekly sales up or down. The outlined box is your plan.</p>
    </section>
    <section class="card"><h3>Before you rely on it</h3>
      <ul class="tips">
        <li>Use quotes, not guesses, for the big costs: energy, rent, insurance, sports TV.</li>
        <li>Everything here is without VAT. VAT goes to HMRC every quarter, so keep it to one side: it isn't yours.</li>
        <li>Check the rent review dates and any annual rent rises in the lease.</li>
        <li>Sales are rarely even across the year. Plan for a quiet January and a busy December.</li>
        <li>Ask an accountant to look over the plan before you sign anything.</li>
      </ul></section>`;

  const drawPnl = () => {
    const s = pnl(st);
    const total = s.sales.total || 1;
    const parts = [["Drinks and food", s.cogs.total, "cogs"], ["Staff", s.staff.total, "staff"], ["Running costs", s.running, "run"], ["Rent", s.rent, "rent"]];
    const left = s.profit;
    document.getElementById("where").innerHTML = s.sales.total ? `
      <div class="bar" role="img" aria-label="${parts.map(([l, v]) => `${l} ${Math.round((v / total) * 100)}p`).join(", ")}, ${left >= 0 ? `profit ${Math.round((left / total) * 100)}p` : "a loss"}">
        ${parts.map(([l, v, k]) => `<span class="seg-${k}" style="width:${Math.max(0, (v / total) * 100)}%"></span>`).join("")}
        ${left > 0 ? `<span class="seg-profit" style="width:${(left / total) * 100}%"></span>` : ""}
      </div>
      <ul class="legend">${parts.map(([l, v, k]) => `<li><i class="seg-${k}"></i>${l} <strong>${Math.round((v / total) * 100)}p</strong></li>`).join("")}
        <li><i class="seg-profit"></i>${left >= 0 ? "Profit" : "Loss"} <strong>${left >= 0 ? "" : "−"}${Math.abs(Math.round((left / total) * 100))}p</strong></li></ul>` : '<p class="muted">Add your sales on the "Your plan" tab.</p>';

    const row = (label, v, cls = "", indent = false) => `<tr class="${cls}"><td>${indent ? '<span class="ind"></span>' : ""}${esc(label)}</td><td class="num">${money0(v)}</td><td class="num wk">${money0(v / s.weeks)}</td><td class="num">${pct1(s.pct(v))}</td></tr>`;
    const costRows = COST_GROUPS.map(([g, t]) => s.costs.filter((c) => c.group === g && c.value).map((c) => row(c.label, c.value, "", true)).join("")).join("");
    document.getElementById("pnlTable").innerHTML = `<div class="table-scroll"><table class="r-table pnl-table">
      <thead><tr><th></th><th class="num">Year</th><th class="num wk">Week</th><th class="num">% sales</th></tr></thead><tbody>
      ${row("Drinks", s.sales.drinks, "", true)}${row("Food", s.sales.food, "", true)}${s.sales.other ? row("Other", s.sales.other, "", true) : ""}
      ${row("Sales (ex VAT)", s.sales.total, "sub")}
      ${row("Cost of drinks", s.cogs.drinks, "", true)}${row("Cost of food", s.cogs.food, "", true)}
      ${row("Gross profit", s.gross, "sub")}
      ${row("Staff (pay, holiday, NI, pension)", s.staff.total)}
      ${costRows}${row("Card and bank charges", s.card, "", true)}
      ${row("Profit before rent", s.beforeRent, "sub")}
      ${row("Rent", s.rent)}
      ${row("Net profit (before your own pay and tax)", s.profit, "total")}
      ${s.loan ? row("Loan repayments", s.loan) + row("Left after loan repayments", s.afterLoan, "total") : ""}
      </tbody></table></div>`;

    const g = sensitivity(st);
    const max = Math.max(...g.flatMap((r) => r.cells.map((c) => Math.abs(c.profit)))) || 1;
    const weekly = s.sales.total / s.weeks;
    document.getElementById("grid").innerHTML = `<div class="table-scroll"><table class="heat" aria-label="Profit for the year at different sales and GP">
      <thead><tr><th scope="col"><span class="sr">Weekly sales</span></th>${GP_STEPS.map((x) => `<th scope="col">${x === 0 ? "Plan" : `${signed(x)} pts`}</th>`).join("")}</tr></thead>
      <tbody>${g.map((r) => `<tr><th scope="row">${r.sales === 0 ? "Plan" : `${signed(r.sales)}%`}<span class="sub">${money0(weekly * (1 + r.sales / 100))}</span></th>
        ${r.cells.map((c) => { const a = Math.min(1, Math.abs(c.profit) / max); return `<td class="${c.profit >= 0 ? "pos" : "neg"}${r.sales === 0 && c.gp === 0 ? " plan" : ""}" style="--a:${(0.12 + a * 0.45).toFixed(2)}"><span class="full">${money0(c.profit)}</span><span class="short">${kShort(c.profit)}</span></td>`; }).join("")}</tr>`).join("")}</tbody></table></div>`;
  };

  // ───────────── Tab: cash ─────────────
  const cashTab = () => `<form class="form" id="cashForm" autocomplete="off">
      <section class="card">
        <h3>Your first 12 weeks</h3>
        <p class="small">Profit is what you make over a year. Cash is what's in the bank on a Tuesday. Rent in advance, the first stock order and a slow start all come out before the takings catch up.</p>
        <div class="row2">
          ${field("c.opening", "Money in the bank at the start", st.cash.opening, { unit: "£" })}
          ${field("c.oneOff", "One-off start-up costs", st.cash.oneOff, { unit: "£", hint: "Legal fees, training, small kit, a launch night" })}
          ${field("c.stock", "Opening stock", st.cash.stock, { unit: "£", hint: "Paid in week 1" })}
          ${field("c.stockWeeks", "Stock you keep", st.cash.stockWeeks, { unit: "weeks' worth", step: "0.5" })}
          ${field("c.credit", "Time to pay suppliers", st.cash.credit, { unit: "weeks", hint: "0 if you pay on delivery" })}
          ${field("c.rampStart", "Week 1 sales", st.cash.rampStart, { unit: "% of normal", step: "5", max: "100" })}
          ${field("c.rampWeeks", "Weeks to reach normal sales", st.cash.rampWeeks, { unit: "weeks" })}
        </div>
      </section>
      <section class="card"><div id="cashOut"></div></section>
    </form>`;

  const drawCash = () => {
    const c = cashflow(st);
    const el = document.getElementById("cashOut");
    const vals = [c.opening, ...c.rows.map((r) => r.balance)];
    const lo = Math.min(0, ...vals), hi = Math.max(0, ...vals);
    const W = 320, H = 150, pad = 4, span = hi - lo || 1;
    const x = (i) => pad + (i / 12) * (W - pad * 2), y = (v) => pad + (1 - (v - lo) / span) * (H - pad * 2);
    const pts = vals.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    const lowI = c.rows.indexOf(c.low) + 1;
    el.innerHTML = `
      <div class="cash-head ${c.low.balance < 0 ? "neg" : ""}">
        <div><span class="lbl">Lowest point</span><strong>${money0(c.low.balance)}</strong><span class="sub">in week ${c.low.week}</span></div>
        <div><span class="lbl">After 12 weeks</span><strong>${money0(c.closing)}</strong><span class="sub">${c.owed ? `with ${money0(c.owed)} still owed to suppliers` : "nothing owed to suppliers"}</span></div>
      </div>
      ${c.low.balance < 0 ? `<p class="alert small">The bank goes overdrawn in week ${c.low.week}. You'd need about ${money0(-c.low.balance)} more at the start, an agreed overdraft, or a cheaper opening.</p>` : ""}
      <svg class="cash-chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Bank balance week by week, lowest ${money0(c.low.balance)} in week ${c.low.week}">
        <line class="zero" x1="${pad}" x2="${W - pad}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}"/>
        <polyline points="${pts}"/>
        <circle cx="${x(lowI).toFixed(1)}" cy="${y(c.low.balance).toFixed(1)}" r="4"/>
      </svg>
      <p class="hint">Bank balance from the start (left) to week 12 (right). The dotted line is £0.</p>
      <details><summary>Week by week</summary>
      <div class="table-scroll"><table class="r-table cash-table"><thead><tr><th>Wk</th><th class="num">Sales in</th><th class="num">Suppliers</th><th class="num">Staff</th><th class="num">Bills</th><th class="num">Rent</th><th class="num">Bank</th></tr></thead><tbody>
      ${c.rows.map((r) => `<tr><td>${r.week}</td><td class="num">${money0(r.sales)}</td><td class="num">${money0(r.supplier + r.oneOff)}</td><td class="num">${money0(r.wages)}</td><td class="num">${money0(r.running + r.loan)}</td><td class="num">${r.rent ? money0(r.rent) : "—"}</td><td class="num ${r.balance < 0 ? "danger-text" : ""}">${money0(r.balance)}</td></tr>`).join("")}
      </tbody></table></div>
      <p class="hint">Week 1 "Suppliers" includes the opening stock and start-up costs. Without VAT: in real life VAT comes in with the takings and goes out to HMRC each quarter.</p></details>`;
  };

  // ───────────── Tab: take-home ─────────────
  const homeTab = () => `<form class="form" id="homeForm" autocomplete="off">
      <section class="card">
        <h3>What's left for you</h3>
        <p class="small">The net profit pays you. How much you keep depends on how the business is set up.</p>
        <div class="seg" role="radiogroup" aria-label="How the business is set up">
          <button type="button" role="radio" data-structure="ltd" class="${st.owners.structure === "ltd" ? "on" : ""}" aria-checked="${st.owners.structure === "ltd"}">Limited company</button>
          <button type="button" role="radio" data-structure="sole" class="${st.owners.structure === "sole" ? "on" : ""}" aria-checked="${st.owners.structure === "sole"}">Self-employed</button>
        </div>
        <div class="row2">
          ${field("o.count", st.owners.structure === "ltd" ? "Directors taking money out" : "Partners sharing the profit", st.owners.count, { min: "1" })}
          ${st.owners.structure === "ltd" ? `${field("o.salary", "Salary each", st.owners.salary, { unit: "£ a year", hint: "£12,570 uses the tax-free allowance" })}
          ${field("o.buffer", "Kept in the company", st.owners.buffer, { unit: "£", hint: "A cushion for quiet months and repairs" })}
          ${field("o.associated", "Companies you control", st.owners.associated, { min: "1", hint: "Including this one. Affects Corporation Tax" })}` : ""}
        </div>
      </section>
      <section class="card"><div id="homeOut"></div></section>
      <details class="card"><summary>Rates used (${RATES.year})</summary>
        <ul class="small">
          <li>Personal Allowance £12,570 (reduced above £100,000). Income tax 20%, 40%, 45%.</li>
          <li>Dividends: first £500 tax-free, then 10.75%, 35.75%, 39.35%.</li>
          <li>Employee NI 8% (2% above £50,270). Employer NI 15% above £5,000.</li>
          <li>Self-employed Class 4 NI 6% on profits from £12,570 to £50,270, then 2%.</li>
          <li>Corporation Tax 19% up to £50,000, 25% over £250,000, marginal relief in between.</li>
        </ul>
        <p class="small">England, Wales and Northern Ireland income tax bands. Scotland's are different. Sources: ${SOURCES.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${t}</a>`).join(", ")}.</p>
      </details>
    </form>`;

  const drawHome = () => {
    const t = takeHome(st);
    const el = document.getElementById("homeOut");
    const line = (l, v, cls = "") => `<tr class="${cls}"><td>${l}</td><td class="num">${money0(v)}</td></tr>`;
    if (t.profit <= 0) { el.innerHTML = '<p class="alert small">There\'s no profit to take out yet. Look at the "What if?" grid on the Profit tab to see what needs to change.</p>'; return; }
    el.innerHTML = t.structure === "sole"
      ? `<div class="cash-head"><div><span class="lbl">Each of you takes home</span><strong>${money0(t.each)}</strong><span class="sub">${money0(t.each / 12)} a month</span></div></div>
        <table class="mini"><tbody>${line("Net profit", t.profit)}${t.count > 1 ? line(`Each share (÷${t.count})`, t.share) : ""}${line("Income tax", -t.incomeTax)}${line("Class 4 National Insurance", -t.ni)}${line("Take-home each", t.each, "total")}</tbody></table>
        <p class="hint">Tax is paid through Self Assessment, in two payments on account (January and July). Put some aside every week. Assumes no other income.</p>`
      : `<div class="cash-head"><div><span class="lbl">Each director takes home</span><strong>${money0(t.each)}</strong><span class="sub">${money0(t.each / 12)} a month</span></div></div>
        ${t.shortfall ? '<p class="alert small">The salaries cost more than the profit. Lower the salaries, or the company makes a loss.</p>' : ""}
        <table class="mini"><tbody>
          ${line("Net profit", t.profit)}${line("Directors' salaries", -t.salaries)}${line("Employer NI on salaries", -t.dirNi)}${line("Profit before Corporation Tax", t.beforeCt, "sub")}${line("Corporation Tax", -t.ct)}${line("Kept in the company", -t.retained)}${line(`Dividends each (÷${t.count})`, t.dividends, "sub")}
        </tbody></table>
        <table class="mini"><tbody>
          ${line("Salary", t.salary)}${line("Income tax on salary", -t.salaryTax)}${line("Employee NI", -t.eeNi)}${line("Dividends", t.dividends)}${line("Dividend tax", -t.dividendTax)}${line("Take-home each", t.each, "total")}
        </tbody></table>
        <p class="hint">Corporation Tax is due 9 months after the company's year end. Dividend tax goes through Self Assessment. Your accountant will find the best mix of salary and dividends for you. Assumes no other income.</p>`;
  };

  // ───────────── Wiring ─────────────
  const set = (name, el) => {
    const v = el.type === "checkbox" ? el.checked : el.value;
    const [a, b] = name.split(".");
    const map = { s: "sales", g: "gp", st: "staff", c: "cash", o: "owners" };
    if (name === "name") st.name = v;
    else if (name === "card") st.card = v;
    else if (name === "cost") st.costs[el.dataset.i].amount = v;
    else if (name === "costper") st.costs[el.dataset.i].per = v;
    else if (name === "costlabel") st.costs[el.dataset.i].label = v;
    else if (a === "rent" || a === "loan") st[a][b] = v;
    else if (map[a]) st[map[a]][b] = v;
  };

  const wire = () => {
    app.querySelectorAll("[data-tab]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.tab; sessionStorage.setItem("pnl-tab", tab); render(); window.scrollTo(0, 0); }));
    app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => { tab = b.dataset.go; sessionStorage.setItem("pnl-tab", tab); render(); window.scrollTo(0, 0); }));
    document.getElementById("keepExample")?.addEventListener("click", () => { persist(); render(); });
    document.getElementById("goBlank")?.addEventListener("click", () => { st = blankPlan(); persist(); render(); });
    for (const id of ["planForm", "cashForm", "homeForm"]) {
      const f = document.getElementById(id);
      if (!f) continue;
      f.addEventListener("submit", (e) => e.preventDefault());
      f.addEventListener("input", (e) => {
        if (!e.target.name) return;
        set(e.target.name, e.target);
        persist();
        summary();
        if (id === "planForm") {
          const s = pnl(st);
          const so = document.getElementById("staffOut"); if (so) so.innerHTML = staffOut(s);
          const sy = document.getElementById("salesYear"); if (sy) sy.textContent = money0(s.sales.total);
        }
        if (id === "cashForm") drawCash();
        if (id === "homeForm") drawHome();
      });
    }
    app.querySelectorAll("[data-structure]").forEach((b) => b.addEventListener("click", () => { st.owners.structure = b.dataset.structure; persist(); render(); }));
    document.getElementById("addCost")?.addEventListener("click", () => {
      st.costs.push({ id: `c-${Date.now().toString(36)}`, group: "running", label: "", amount: "", per: "month", custom: true });
      persist(); render();
      const ins = app.querySelectorAll("input[name=costlabel]"); ins[ins.length - 1]?.focus();
    });
    // Two taps to reset, so a plan isn't wiped by accident.
    app.querySelectorAll("[data-reset]").forEach((b) => b.addEventListener("click", () => {
      if (!b.dataset.armed) { b.dataset.armed = "1"; b.textContent = "Tap again to confirm"; setTimeout(() => { delete b.dataset.armed; b.textContent = b.dataset.reset === "blank" ? "Clear everything" : "Reset to the example"; }, 4000); return; }
      st = b.dataset.reset === "blank" ? blankPlan() : examplePlan(); persist(); render(); toast(b.dataset.reset === "blank" ? "Plan cleared" : "Example plan loaded");
    }));
    app.querySelectorAll("[data-delcost]").forEach((b) => b.addEventListener("click", () => { st.costs.splice(Number(b.dataset.delcost), 1); persist(); render(); }));
    ctx.wirePdfButtons(
      () => pnlPdf({ plan: st, result: pnl(st), grid: sensitivity(st), cash: cashflow(st), home: takeHome(st) }),
      () => `${(st.name || "pub-plan").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").toLowerCase() || "pub-plan"}-pnl.pdf`);
  };

  render();
}
