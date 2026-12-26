// Zero-setup Rota legal & cost checker UI (#/tools/rota).
import { DAYS, checkRota, sampleRota, shiftDuration, parseShiftText } from "./rota.js";
import { complianceUrlFor } from "./scoring.js";

const money2 = (n) => "£" + Number(n || 0).toFixed(2);
const money0 = (n) => "£" + Math.round(Number(n || 0)).toLocaleString("en-GB");

export function rotaView(ctx) {
  const { app, header, esc, toast, pref, uid } = ctx;
  let state;
  try {
    state = JSON.parse(pref.get("rota") || "null");
  } catch {
    state = null;
  }
  if (!state || !Array.isArray(state.staff)) state = sampleRota();

  const save = () => {
    try { pref.set("rota", JSON.stringify(state)); } catch {}
  };

  function renderResults() {
    const out = checkRota(state);
    const { totals, flags, errorCount, warnCount, staffSummaries } = out;
    const pctText = totals.totalPct == null ? "Enter weekly sales" : `${totals.totalPct.toFixed(1)}% (gross ${totals.grossPct.toFixed(1)}%)`;
    const pctWarn = totals.totalPct != null && totals.targetLabourPct > 0 && totals.totalPct > totals.targetLabourPct;

    document.getElementById("rotaSummary").innerHTML = `
      <div class="pnl-summary">
        <div class="stat big">
          <span class="lbl">Estimated weekly labour</span>
          <strong>${money0(totals.totalCost)}</strong>
          <span class="sub">Gross ${money0(totals.grossPay)} + ${state.onCostPct}% on-costs (${money0(totals.onCosts)}) · ${totals.hours.toFixed(1)}h</span>
        </div>
        <div class="stat ${pctWarn ? "warn" : ""}">
          <span class="lbl">Labour % of net sales</span>
          <strong>${totals.totalPct == null ? "—" : `${totals.totalPct.toFixed(1)}%`}</strong>
          <span class="sub">${totals.targetLabourPct ? `Target ${totals.targetLabourPct}% · ${pctText}` : pctText}</span>
        </div>
        <div class="stat ${errorCount ? "warn" : ""}">
          <span class="lbl">Working Time checks</span>
          <strong>${errorCount ? `${errorCount} flag${errorCount === 1 ? "" : "s"} to review` : "0 flags"}</strong>
          <span class="sub">${warnCount ? `${warnCount} check${warnCount === 1 ? "" : "s"}` : errorCount ? "Review highlighted shifts" : "No common shift flags found"}</span>
        </div>
      </div>`;

    const flagsEl = document.getElementById("rotaFlags");
    if (!flags.length) {
      flagsEl.innerHTML = `<p class="ok-text small"><strong>No common Working Time flags found for this single week.</strong> This quick check uses gross shift spans and does not account for multi-week 17-week averages, prior-week Sunday rest, unpaid break deductions, or specific exemptions — verify against official guidance before signing off.</p>`;
    } else {
      flagsEl.innerHTML = `<ul class="rota-flags">${flags.map((f) => `
        <li class="rota-flag ${f.severity}">
          <span class="tag ${f.severity === "error" ? "critical" : "gp"}">${f.severity === "error" ? "Review before posting" : "Check"}</span>
          <strong>${esc(f.rule)}</strong>
          <p class="small">${esc(f.detail)}</p>
          ${f.complianceQuery ? `<a class="law-link no-print" href="${esc(complianceUrlFor({ q: f.complianceQuery, nation: "E" }))}" target="_blank" rel="noopener noreferrer">Check UK law &amp; guidance →</a>` : ""}
        </li>`).join("")}</ul>`;
    }

    const tableBody = staffSummaries.map((s) => `
      <tr>
        <td>${esc(s.name)}${s.ageBand === "u18" ? ' <span class="tag nation">Under 18</span>' : ""}</td>
        <td class="num">${s.hours.toFixed(1)}h</td>
        <td class="num">${money2(s.grossPay)}</td>
        <td class="num">${s.daysWorked}/7 days</td>
        <td class="num">${s.breaksNeededCount} shift${s.breaksNeededCount === 1 ? "" : "s"} need break</td>
      </tr>`).join("");
    document.getElementById("rotaBreakdown").innerHTML = `
      <table class="r-table">
        <caption>Weekly hours, gross pay and mandatory break counts per team member</caption>
        <thead><tr><th scope="col">Team member</th><th scope="col" class="num">Hours</th><th scope="col" class="num">Gross pay</th><th scope="col" class="num">Days</th><th scope="col" class="num">Breaks required</th></tr></thead>
        <tbody>${tableBody}</tbody>
      </table>`;
  }

  function render() {
    app.innerHTML = `${header("Rota legal & cost checker", "#/tools")}
    <main id="main" tabindex="-1">
      <section class="card">
        <p class="small">Type shifts directly (e.g. <code>12:00-18:00</code> or leave blank for Off). Scheduled hours show gross shift duration (unpaid breaks are not deducted automatically), flagging overnight rest, under-18 late finishes, weekly rest, and labour cost before you post the rota.</p>
        <p class="muted small no-print">Quick single-week sanity check offline. Need to build and publish a full weekly rota against sales forecasts? Open <a href="https://rota.cellardoorhospitality.co.uk/" target="_blank" rel="noopener noreferrer">Workforce Planner</a>.</p>
        <div class="row no-print" style="margin-top:8px">
          <button type="button" class="btn secondary small" id="loadSampleRota">Load example pub rota</button>
          <button type="button" class="btn secondary small" id="clearRota">Clear shifts</button>
          <button type="button" class="btn small" id="printRota">Print check sheet</button>
        </div>
      </section>

      <div id="rotaSummary" aria-live="polite"></div>

      <section class="card">
        <h2 class="rota-heading">Working Time &amp; compliance flags</h2>
        <div id="rotaFlags" aria-live="polite"></div>
      </section>

      <section class="card form no-print">
        <h2 class="rota-heading">Trade &amp; pay assumptions</h2>
        <div class="row3">
          <label>Weekly net sales (£ ex VAT)<input id="rSales" type="number" inputmode="decimal" step="50" min="0" value="${esc(state.weeklySales ?? "")}"></label>
          <label>Target labour %<input id="rTarget" type="number" inputmode="decimal" step="0.5" min="0" max="100" value="${esc(state.targetLabourPct ?? 28)}"></label>
          <label>Estimated employer on-costs %<input id="rOncost" type="number" inputmode="decimal" step="0.5" min="0" max="50" value="${esc(state.onCostPct ?? 18)}"></label>
        </div>
      </section>

      <section class="card no-print">
        <h2 class="rota-heading">Weekly shifts (Mon–Sun)</h2>
        <p class="hint small">Past-midnight finishes (e.g. <code>18:00-00:30</code>) are supported automatically.</p>
        <div id="rotaStaff">${state.staff.map((p, idx) => `
          <article class="rota-person" data-idx="${idx}">
            <div class="rota-person-head">
              <input name="name" aria-label="Staff name" value="${esc(p.name)}" placeholder="Name & role">
              <select name="ageBand" aria-label="Age group">
                <option value="adult" ${p.ageBand !== "u18" ? "selected" : ""}>Adult (18+)</option>
                <option value="u18" ${p.ageBand === "u18" ? "selected" : ""}>Under 18</option>
              </select>
              <input name="rate" type="number" step="0.01" min="0" aria-label="Hourly rate (£)" value="${esc(p.rate)}" placeholder="£/hr">
              <button type="button" class="link danger" data-del-staff="${idx}">Remove</button>
            </div>
            <div class="rota-days">
              ${DAYS.map((d) => {
                const raw = p.shifts?.[d] || "";
                const parsed = parseShiftText(raw);
                const hrs = parsed && !parsed.invalid ? `${shiftDuration(parsed.start, parsed.end).toFixed(1)}h` : "";
                return `<label>${d}<span class="muted small r-hrs">${hrs}</span><input data-day="${d}" value="${esc(raw)}" placeholder="Off"></label>`;
              }).join("")}
            </div>
          </article>`).join("")}
        </div>
        <button type="button" class="btn secondary small-btn" id="addStaffRota">+ Add person</button>
      </section>

      <section class="card">
        <h2 class="rota-heading">Cost &amp; break summary</h2>
        <div class="table-scroll" id="rotaBreakdown"></div>
      </section>
    </main>`;

    renderResults();

    document.getElementById("rSales").addEventListener("input", (e) => { state.weeklySales = Number(e.target.value) || 0; save(); renderResults(); });
    document.getElementById("rTarget").addEventListener("input", (e) => { state.targetLabourPct = Number(e.target.value) || 0; save(); renderResults(); });
    document.getElementById("rOncost").addEventListener("input", (e) => { state.onCostPct = Number(e.target.value) || 0; save(); renderResults(); });

    document.getElementById("rotaStaff").addEventListener("input", (e) => {
      const card = e.target.closest("[data-idx]");
      if (!card) return;
      const p = state.staff[Number(card.dataset.idx)];
      if (e.target.name === "name") p.name = e.target.value;
      else if (e.target.name === "ageBand") p.ageBand = e.target.value;
      else if (e.target.name === "rate") p.rate = Number(e.target.value) || 0;
      else if (e.target.dataset.day) {
        p.shifts ||= {};
        p.shifts[e.target.dataset.day] = e.target.value;
        const parsed = parseShiftText(e.target.value);
        const hSpan = e.target.parentElement.querySelector(".r-hrs");
        if (hSpan) hSpan.textContent = parsed && !parsed.invalid ? `${shiftDuration(parsed.start, parsed.end).toFixed(1)}h` : "";
      }
      save();
      renderResults();
    });

    document.getElementById("rotaStaff").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-del-staff]");
      if (!btn) return;
      state.staff.splice(Number(btn.dataset.delStaff), 1);
      save();
      render();
    });

    document.getElementById("addStaffRota").addEventListener("click", () => {
      state.staff.push({ id: uid("staff"), name: "", ageBand: "adult", rate: 12.71, shifts: {} });
      save();
      render();
    });

    document.getElementById("loadSampleRota").addEventListener("click", () => {
      state = sampleRota();
      save();
      render();
      toast("Example pub rota loaded");
    });

    document.getElementById("clearRota").addEventListener("click", () => {
      state.staff = state.staff.map((p) => ({ ...p, shifts: {} }));
      save();
      render();
      toast("Shifts cleared");
    });

    document.getElementById("printRota").addEventListener("click", () => window.print());
  }

  render();
}
