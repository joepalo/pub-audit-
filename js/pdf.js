import { CARDS } from "./cards.js";
// PDF reports, made on the device. Nothing is uploaded: jsPDF draws the file in
// the browser, so it works offline too. The library (about 450 KB) only loads
// the first time someone makes a PDF.

const C = {
  ink: [28, 31, 36], mustard: [242, 188, 66], muted: [90, 82, 70], line: [220, 207, 184],
  bad: [196, 38, 26], warn: [138, 83, 0], ok: [44, 107, 69], pink: [140, 40, 82], paper: [244, 236, 221],
};
const A4 = { w: 210, h: 297, m: 16 };
const FONT = "WorkSans", SLAB = "AlfaSlab";

let libPromise, fontCache;

function loadScript(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = src; s.onload = resolve; s.onerror = () => reject(new Error("Couldn't load the PDF maker. Check your connection and try again."));
    document.head.appendChild(s);
  });
}

async function lib() {
  libPromise ||= (async () => {
    if (!window.jspdf) await loadScript("vendor/jspdf.umd.min.js");
    if (!window.jspdf.jsPDF.API.autoTable) await loadScript("vendor/jspdf.plugin.autotable.min.js");
    return window.jspdf.jsPDF;
  })().catch((e) => { libPromise = null; throw e; });
  return libPromise;
}

async function fonts() {
  if (fontCache) return fontCache;
  const files = { "WorkSans-Regular.ttf": "fonts/pdf/WorkSans-Regular.ttf", "WorkSans-Bold.ttf": "fonts/pdf/WorkSans-Bold.ttf", "AlfaSlabOne-Regular.ttf": "fonts/pdf/AlfaSlabOne-Regular.ttf" };
  const out = {};
  for (const [name, url] of Object.entries(files)) {
    const buf = new Uint8Array(await (await fetch(url)).arrayBuffer());
    let bin = "";
    for (let i = 0; i < buf.length; i += 0x8000) bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    out[name] = btoa(bin);
  }
  return (fontCache = out);
}

function addFonts(doc, f) {
  doc.addFileToVFS("WorkSans-Regular.ttf", f["WorkSans-Regular.ttf"]); doc.addFont("WorkSans-Regular.ttf", FONT, "normal");
  doc.addFileToVFS("WorkSans-Bold.ttf", f["WorkSans-Bold.ttf"]); doc.addFont("WorkSans-Bold.ttf", FONT, "bold");
  doc.addFileToVFS("AlfaSlabOne-Regular.ttf", f["AlfaSlabOne-Regular.ttf"]); doc.addFont("AlfaSlabOne-Regular.ttf", SLAB, "normal");
}

// Draw an SVG (the wordmark) to a PNG so it can go in the PDF.
function svgToPng(url, wPx) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const h = Math.round((img.naturalHeight / img.naturalWidth) * wPx) || Math.round(wPx / 4);
      const c = document.createElement("canvas"); c.width = wPx; c.height = h;
      c.getContext("2d").drawImage(img, 0, 0, wPx, h);
      resolve({ data: c.toDataURL("image/png"), ratio: h / wPx });
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

// Photos are resized for the PDF so the file stays small enough to email.
async function photoData(blob, max = 900) {
  let bmp;
  try {
    bmp = await createImageBitmap(blob);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return { data: c.toDataURL("image/jpeg", 0.72), ratio: c.height / c.width };
  } catch { return null; }
  finally { bmp?.close?.(); }
}

// A small page-layout helper: tracks the cursor and starts new pages as needed.
function layout(doc) {
  const L = { y: A4.m, x: A4.m, w: A4.w - A4.m * 2 };
  L.ensure = (h) => { if (L.y + h > A4.h - A4.m - 8) { doc.addPage(); L.y = A4.m; } };
  L.text = (str, { size = 10, style = "normal", color = C.ink, font = FONT, gap = 1.6, indent = 0, width } = {}) => {
    doc.setFont(font, style); doc.setFontSize(size); doc.setTextColor(...color);
    const lines = doc.splitTextToSize(String(str ?? ""), (width ?? L.w) - indent);
    const lh = size * 0.3528 * 1.32;
    for (const line of lines) { L.ensure(lh); doc.text(line, L.x + indent, L.y + lh * 0.8); L.y += lh; }
    L.y += gap;
  };
  L.rule = (color = C.ink, wgt = 0.6) => { doc.setDrawColor(...color); doc.setLineWidth(wgt); doc.line(L.x, L.y, L.x + L.w, L.y); L.y += 3; };
  L.heading = (str) => { L.ensure(16); L.y += 3; L.text(str, { size: 13, style: "bold", gap: 0.5 }); L.rule(C.ink, 0.5); };
  return L;
}

function stamp(doc, x, y, label, color) {
  doc.setFont(FONT, "bold"); doc.setFontSize(7.5);
  const w = doc.getTextWidth(label) + 4;
  doc.setDrawColor(...color); doc.setLineWidth(0.4); doc.setTextColor(...color);
  doc.roundedRect(x, y, w, 5, 0.6, 0.6);
  doc.text(label, x + 2, y + 3.55);
  return w;
}

function footer(doc, left) {
  const n = doc.getNumberOfPages();
  for (let i = 1; i <= n; i++) {
    doc.setPage(i);
    doc.setDrawColor(...C.line); doc.setLineWidth(0.3);
    doc.line(A4.m, A4.h - 12, A4.w - A4.m, A4.h - 12);
    doc.setFont(FONT, "normal"); doc.setFontSize(7.5); doc.setTextColor(...C.muted);
    doc.text(left, A4.m, A4.h - 8);
    doc.text(`Page ${i} of ${n}`, A4.w - A4.m, A4.h - 8, { align: "right" });
  }
}

async function brandHeader(doc, L, kicker) {
  // Hatch band: the brand's diagonal stripe, kept to one thin strip.
  doc.setFillColor(...C.ink); doc.rect(0, 0, A4.w, 4, "F");
  doc.setDrawColor(...C.mustard); doc.setLineWidth(1.1);
  for (let x = -6; x < A4.w + 6; x += 3.2) doc.line(x, 4, x + 4, 0);
  doc.setFillColor(...C.ink); doc.rect(0, 4, A4.w, 0.6, "F");
  L.y = 12;
  const logo = await svgToPng("img/wordmark-on-light.svg", 900);
  if (logo) { const w = 46; doc.addImage(logo.data, "PNG", L.x, L.y, w, w * logo.ratio); }
  doc.setFont(FONT, "bold"); doc.setFontSize(9); doc.setTextColor(...C.muted);
  doc.text(kicker, A4.w - A4.m, L.y + 5, { align: "right" });
  L.y += logo ? 46 * logo.ratio + 6 : 12;
}

const KLABEL = { law: "Legal requirement", gp: "Good practice", std: "Pub standard" };
const KORDER = { law: 0, gp: 1, std: 2 };
const ANS = { yes: ["MET", C.ok], partial: ["PARTLY MET", C.warn], no: ["NOT MET", C.bad], na: ["N/A", C.muted] };
const STATUS = { open: "Open", "in-progress": "In progress", done: "Done" };
const PRIORITY = { now: "Immediately", week: "Within 7 days", month: "Within 30 days", custom: "Added" };

// Audit report (mode "report") or just the action plan for the team (mode "actions").
export async function auditPdf({ audit: a, secs, score: s, photos = [], prev, cmp, mode = "report", h }) {
  const jsPDF = await lib();
  const f = await fonts();
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  addFonts(doc, f);
  doc.setProperties({ title: `${mode === "actions" ? "Action plan" : "Venue Audit report"}: ${a.site}`, subject: h.scopeLabel(a.scope), creator: "Venue Audit by Cellar Door Hospitality" });
  const L = layout(doc);
  await brandHeader(doc, L, mode === "actions" ? "ACTION PLAN" : "VENUE AUDIT REPORT");

  L.text(a.site, { font: SLAB, size: 22, gap: 1 });
  L.text(`${h.scopeLabel(a.scope)} audit`, { size: 11, style: "bold", gap: 0.6 });
  L.text([h.fmtDate(a.date), h.NATION[a.nation], `Auditor: ${a.auditor || "—"}`, a.manager ? `Manager on duty: ${a.manager}` : ""].filter(Boolean).join("  ·  "), { size: 9.5, color: C.muted, gap: 3 });

  const issues = a.actions.filter((x) => x.qid);
  const legal = issues.filter((x) => x.kind === "law").length;
  const stdCount = issues.filter((x) => x.kind === "std").length;
  const gpCount = issues.length - legal - stdCount;
  const counts = `${legal} legal requirement${legal === 1 ? "" : "s"}  ·  ${gpCount} good practice  ·  ${stdCount} pub standard${stdCount === 1 ? "" : "s"}`;

  if (mode === "report") {
    // Score block
    L.ensure(26);
    const top = L.y;
    doc.setDrawColor(...C.ink); doc.setLineWidth(0.6); doc.rect(L.x, top, L.w, 22);
    doc.setFont(SLAB, "normal"); doc.setFontSize(26);
    const crit = s.rating?.key === "critical";
    doc.setTextColor(...(crit ? C.bad : C.ink));
    doc.text(s.pct != null ? `${s.pct}%` : "—", L.x + 5, top + 14.5);
    doc.setFont(FONT, "bold"); doc.setFontSize(12);
    doc.text(s.rating?.label || "Not started", L.x + 42, top + 9.5);
    doc.setFont(FONT, "normal"); doc.setFontSize(9); doc.setTextColor(...C.muted);
    doc.text(`${s.answered} of ${s.total} checks answered${s.complete ? "" : " (not complete)"}`, L.x + 42, top + 15);
    doc.text(`Issues: ${counts}`, L.x + 42, top + 19.5);
    L.y = top + 27;

    if (s.criticalFails.length) {
      L.ensure(14);
      const y0 = L.y;
      L.x += 4; L.w -= 8; L.y += 3;
      L.text("Critical items not met: fix now", { size: 10.5, style: "bold", color: C.bad, gap: 1 });
      for (const q of s.criticalFails) L.text(`•  ${q.q}`, { size: 9.5, gap: 0.6 });
      L.x -= 4; L.w += 8; L.y += 2;
      doc.setDrawColor(...C.bad); doc.setLineWidth(0.8); doc.line(L.x, y0, L.x, L.y);
      L.y += 3;
    }

    if (cmp && prev) {
      L.heading("Compared with the last audit");
      const d = cmp.delta == null ? "" : cmp.delta === 0 ? " (no change)" : ` (${cmp.delta > 0 ? "+" : "−"}${Math.abs(cmp.delta)})`;
      L.text(`Last audit ${h.fmtDate(prev.date)}: ${cmp.prevPct ?? "—"}%. Now ${cmp.pct ?? "—"}%${d}. ${cmp.fixed.length} fixed, ${cmp.repeat.length} repeat, ${cmp.newIssues.length} new.`, { size: 10 });
      if (cmp.repeat.length) {
        L.text("Repeat issues", { size: 9.5, style: "bold", gap: 0.6 });
        for (const x of cmp.repeat) L.text(`•  ${x.q.q}  (${x.section})`, { size: 9, gap: 0.4 });
        L.y += 1.5;
      }
    }

    L.heading("Scores by section");
    doc.autoTable({
      startY: L.y, margin: { left: A4.m, right: A4.m, bottom: A4.m + 8 },
      head: [["Section", "Area", "Score", "Answered"]],
      body: [
        ...s.bySection.map((x) => [x.title, x.area, `${x.pct != null ? x.pct + "%" : "—"}${cmp?.bySection[x.id]?.delta ? ` (${cmp.bySection[x.id].delta > 0 ? "+" : "−"}${Math.abs(cmp.bySection[x.id].delta)})` : ""}`, `${x.answered}/${x.total}`]),
        ...h.AREAS.filter((ar) => s.byArea[ar]).map((ar) => [{ content: ar, styles: { fontStyle: "bold" } }, "", { content: s.byArea[ar].pct != null ? s.byArea[ar].pct + "%" : "—", styles: { fontStyle: "bold" } }, ""]),
      ],
      ...tableStyle([2, 3]), columnStyles: { 2: { halign: "right" }, 3: { halign: "right" } },
    });
    L.y = doc.lastAutoTable.finalY + 4;

    // Findings: legal requirements first, then good practice, each in audit order.
    const findings = [];
    for (const sec of secs) for (const q of h.questionsFor(sec, a.nation)) {
      const e = a.answers[q.id] || {};
      const ph = photos.filter((p) => p.qid === q.id);
      const issue = e.answer === "no" || e.answer === "partial";
      if (issue || e.note || ph.length) findings.push({ sec, q, e, ph, issue });
    }
    findings.sort((x, y) => (y.issue - x.issue) || ((KORDER[x.q.kind] ?? 3) - (KORDER[y.q.kind] ?? 3)));
    L.heading("Findings");
    if (!findings.length) L.text("No issues recorded.", { color: C.muted });
    for (const fnd of findings) {
      L.ensure(22);
      const [lab, col] = ANS[fnd.e.answer] || ["NOT ANSWERED", C.muted];
      let x = L.x;
      x += stamp(doc, x, L.y, lab, col) + 2;
      x += stamp(doc, x, L.y, KLABEL[fnd.q.kind].toUpperCase(), fnd.q.kind === "law" ? C.pink : fnd.q.kind === "std" ? C.warn : C.muted) + 2;
      if (fnd.q.critical) x += stamp(doc, x, L.y, "CRITICAL", C.bad) + 2;
      doc.setFont(FONT, "normal"); doc.setFontSize(8); doc.setTextColor(...C.muted);
      doc.text(fnd.sec.title, x + 1, L.y + 3.6);
      L.y += 7;
      L.text(fnd.q.q, { size: 10.5, style: "bold", gap: 0.6 });
      L.text(fnd.q.ref, { size: 8, color: C.muted, gap: 1 });
      if (fnd.e.note) L.text(fnd.e.note, { size: 9.5, gap: 1.2 });
      if (fnd.ph.length) {
        const pw = 52, gapX = 4;
        let col = 0, rowH = 0;
        for (const p of fnd.ph) {
          const img = await photoData(p.blob);
          if (!img) continue;
          const ph = Math.min(pw * img.ratio, 60);
          if (col === 0) L.ensure(ph + 2);
          doc.addImage(img.data, "JPEG", L.x + col * (pw + gapX), L.y, ph / img.ratio, ph);
          rowH = Math.max(rowH, ph);
          if (++col === 3) { L.y += rowH + 3; col = 0; rowH = 0; }
        }
        if (col) L.y += rowH + 3;
      }
      doc.setDrawColor(...C.line); doc.setLineWidth(0.3); doc.line(L.x, L.y, L.x + L.w, L.y); L.y += 4;
    }
  } else {
    L.text(`${issues.filter((x) => x.status !== "done").length + a.actions.filter((x) => !x.qid && x.status !== "done").length} open actions  ·  ${counts}. Tick each one off when it's done.`, { size: 10, gap: 3 });
  }

  // Action plan (both modes)
  L.heading("Action plan");
  const rows = a.actions.map((x) => [
    { content: PRIORITY[x.priority] || "", styles: { textColor: x.priority === "now" ? C.bad : x.priority === "week" ? C.warn : C.ink, fontStyle: x.priority === "now" ? "bold" : "normal" } },
    { content: `${x.action || x.issue || ""}${x.finding ? `\nCurrent finding: ${x.finding}` : ""}\n${x.section || ""}${x.kind ? ` · ${KLABEL[x.kind]}` : ""}` },
    x.owner || "",
    h.fmtDate(x.due) || "",
    mode === "actions" ? (x.status === "done" ? "Done" : "") : STATUS[x.status] || "Open",
  ]);
  if (rows.length) {
    doc.autoTable({
      startY: L.y, margin: { left: A4.m, right: A4.m, bottom: A4.m + 8 },
      head: [["When", "Action", "Owner", "Due", mode === "actions" ? "Done" : "Status"]],
      body: rows, ...tableStyle(),
      columnStyles: { 0: { cellWidth: 26 }, 2: { cellWidth: 26 }, 3: { cellWidth: 24 }, 4: { cellWidth: 18 } },
      didDrawCell: (d) => {
        if (mode === "actions" && d.section === "body" && d.column.index === 4 && !d.cell.raw) {
          doc.setDrawColor(...C.ink); doc.setLineWidth(0.35); doc.rect(d.cell.x + 2.5, d.cell.y + 2.2, 4, 4);
        }
      },
    });
    L.y = doc.lastAutoTable.finalY + 6;
  } else L.text("No actions.", { color: C.muted });

  // Sign-off
  L.ensure(24);
  L.y += 4;
  doc.setDrawColor(...C.ink); doc.setLineWidth(0.3);
  const half = (L.w - 10) / 2;
  for (const [i, label] of ["Auditor signature", "Manager signature"].entries()) {
    const x = L.x + i * (half + 10);
    doc.line(x, L.y + 10, x + half, L.y + 10);
    doc.setFont(FONT, "normal"); doc.setFontSize(8.5); doc.setTextColor(...C.muted);
    doc.text(`${label}                      Date`, x, L.y + 14.5);
  }
  L.y += 20;
  L.text(`Guidance, not legal advice. Check the premises licence conditions and local authority advice. Question bank last reviewed ${h.LAST_REVIEWED}.`, { size: 8, color: C.muted });

  footer(doc, `Venue Audit by Cellar Door Hospitality  ·  ${a.site}  ·  ${h.fmtDate(a.date)}`);
  return doc.output("blob");
}

// Tronc payout sheet
export async function troncPdf({ st, result: r, payBy, h }) {
  const jsPDF = await lib();
  const f = await fonts();
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  addFonts(doc, f);
  doc.setProperties({ title: "Tronc payout sheet", creator: "Venue Audit by Cellar Door Hospitality" });
  const L = layout(doc);
  await brandHeader(doc, L, "TRONC PAYOUT SHEET");
  const money = (n) => "£" + Number(n || 0).toFixed(2);
  L.text("Tronc payout sheet", { font: SLAB, size: 20, gap: 1 });
  L.text(st.from || st.to ? `${st.from ? h.fmtDate(st.from) : "…"} to ${st.to ? h.fmtDate(st.to) : "…"}` : "Period not set", { size: 11, style: "bold", gap: 0.6 });
  L.text(`Total ${money(r.total)}  (card ${money(st.card)}, cash ${money(st.cash)}, service charge ${money(st.service)})`, { size: 10, gap: 3 });
  const inc = st.roles.filter((x) => x.included !== false), exc = st.roles.filter((x) => x.included === false);
  L.text(`Rules: ${st.method === "hours" ? "shared by hours worked. Every hour counts the same." : `shared by hours worked × role weighting: ${inc.map((x) => `${x.name} ${Number(x.weight)}`).join(", ")}.`}${exc.length ? ` Not included: ${exc.map((x) => x.name).join(", ")}.` : ""}`, { size: 9.5, gap: 3 });
  doc.autoTable({
    startY: L.y, margin: { left: A4.m, right: A4.m, bottom: A4.m + 8 },
    head: [["Name", "Role", "Hours", "Share", "Pay", "Per hour"]],
    body: [
      ...r.rows.map((x) => [x.name, x.role, String(x.hours), x.points ? `${Math.round(x.pct * 10) / 10}%` : "Not included", money(x.pay), x.perHour ? money(x.perHour) : "—"]),
      [{ content: "Total", styles: { fontStyle: "bold" } }, "", String(r.rows.reduce((t, x) => t + (x.points ? x.hours : 0), 0)), "100%", { content: money(r.rows.reduce((t, x) => t + x.pay, 0)), styles: { fontStyle: "bold" } }, ""],
    ],
    ...tableStyle([2, 3, 4, 5]), columnStyles: { 2: { halign: "right" }, 3: { halign: "right" }, 4: { halign: "right" }, 5: { halign: "right" } },
  });
  L.y = doc.lastAutoTable.finalY + 5;
  L.text("Rounded to the penny. Payouts add up to the total.", { size: 8.5, color: C.muted });
  if (payBy) {
    const d = typeof payBy === "object" ? payBy : { date: payBy, spansMonths: false, laterDate: null };
    if (d.date) {
      const msg = d.spansMonths && d.laterDate
        ? `Pay by ${h.fmtDate(d.date)} for tips from the earlier month (by ${h.fmtDate(d.laterDate)} for the later month).`
        : `Pay by ${h.fmtDate(d.date)} (the end of the month after the tips were received).`;
      L.text(msg, { size: 10, style: "bold", gap: 6 });
    }
  }
  L.ensure(20);
  doc.setDrawColor(...C.ink); doc.setLineWidth(0.3);
  const third = (L.w - 16) / 3;
  ["Prepared by", "Checked by", "Date"].forEach((label, i) => {
    const x = L.x + i * (third + 8);
    doc.line(x, L.y + 10, x + third, L.y + 10);
    doc.setFont(FONT, "normal"); doc.setFontSize(8.5); doc.setTextColor(...C.muted); doc.text(label, x, L.y + 14.5);
  });
  L.y += 22;
  L.text("A calculator to help share tips fairly and show the working. It isn't tax, payroll or legal advice.", { size: 8, color: C.muted });
  footer(doc, "Tronc payout sheet  ·  Venue Audit by Cellar Door Hospitality");
  return doc.output("blob");
}

function tableStyle(right = []) {
  return {
    // Headings follow their column's alignment, so "Score" sits over the numbers.
    didParseCell: (d) => { if (d.section === "head" && right.includes(d.column.index)) d.cell.styles.halign = "right"; },
    theme: "plain",
    styles: { font: FONT, fontSize: 9, textColor: C.ink, cellPadding: { top: 2, bottom: 2, left: 2, right: 2 }, lineColor: C.line, lineWidth: { bottom: 0.25 }, overflow: "linebreak" },
    headStyles: { font: FONT, fontStyle: "bold", fontSize: 8, textColor: C.muted, lineColor: C.ink, lineWidth: { bottom: 0.5 } },
  };
}

// Save or share the file. Share uses the phone's share sheet (email, WhatsApp, Files).
export const canShareFiles = () => {
  try { return !!navigator.canShare && navigator.canShare({ files: [new File([""], "t.pdf", { type: "application/pdf" })] }); } catch { return false; }
};

export async function deliver(blob, filename, how = "download") {
  const file = new File([blob], filename, { type: "application/pdf" });
  if (how === "share" && canShareFiles()) {
    try { await navigator.share({ files: [file], title: filename.replace(/\.pdf$/, "") }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "cancelled"; }
  }
  const url = URL.createObjectURL(file);
  const link = document.createElement("a");
  link.href = url; link.download = filename;
  document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return "downloaded";
}

export const fileSafe = (s) => String(s || "audit").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/&/g, "and").replace(/[^\w]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "audit";

// ───────────── Shift cards ─────────────

const CHECK = { done: ["DONE", C.ok], no: ["NOT DONE", C.bad], na: ["N/A", C.muted] };

async function newDoc(title) {
  const jsPDF = await lib();
  const f = await fonts();
  const doc = new jsPDF({ unit: "mm", format: "a4", compress: true });
  addFonts(doc, f);
  doc.setProperties({ title, creator: "Venue Audit by Cellar Door Hospitality" });
  return doc;
}

// A filled-in card, as completed in the app.
export async function cardPdf({ record: r, card: c, h }) {
  const doc = await newDoc(`${c.title}: ${h.fmtDate(r.date)}`);
  const L = layout(doc);
  await brandHeader(doc, L, "SHIFT CARD");
  L.text(c.title, { font: SLAB, size: 20, gap: 1 });
  L.text([h.fmtDate(r.date), r.session, r.site, r.by ? `Completed by ${r.by}` : ""].filter(Boolean).join("  ·  "), { size: 10, color: C.muted, gap: 4 });

  if (c.sheet) {
    if (r.forecast) L.text(`Forecast: ${r.forecast}`, { size: 10.5, style: "bold", gap: 2 });
    const team = r.team.filter((t) => t.name || t.shift || t.role);
    if (team.length) {
      L.heading("Who's on");
      doc.autoTable({ startY: L.y, margin: { left: A4.m, right: A4.m, bottom: A4.m + 8 }, head: [["Name", "Shift", "Role"]], body: team.map((t) => [t.name, t.shift, t.role]), ...tableStyle() });
      L.y = doc.lastAutoTable.finalY + 4;
    }
    for (const [label, v] of [["Bookings and things to know", r.bookings], ["Events and local trade", r.events]]) if (v) { L.heading(label); L.text(v, { size: 10 }); }
    if (r.upsell) { L.heading("Upsell of the day"); L.text(`${r.upsell}${r.target ? `   Target: ${r.target}` : ""}${r.sold ? `   Sold: ${r.sold}` : ""}`, { size: 10 }); }
    if (r.handover) { L.heading("Other business and handover"); L.text(`${r.handover}${r.handoverOwner ? `\nOwner: ${r.handoverOwner}` : ""}`, { size: 10 }); }
  }
  if (c.incident) {
    L.heading("The incident");
    for (const [label, v] of [["Time", r.time], ["Table or guest", r.table], ["What happened", r.what], ["What we offered", r.offered], ["Cost of the fix", r.cost]]) if (v) L.text(`${label}: ${v}`, { size: 10, gap: 1 });
  }

  L.heading(c.sheet ? "Covered in the briefing" : "The card");
  c.items.forEach((text, i) => {
    L.ensure(9);
    const st = r.checks?.[i];
    const [lab, col] = CHECK[st] || ["—", C.muted];
    const w = st ? stamp(doc, L.x, L.y, lab, col) : 0;
    const y0 = L.y;
    L.x += 26; L.w -= 26;
    L.text(text, { size: 10, gap: 0.8 });
    const a = r.actions?.[i];
    if (st === "no" && a) L.text(`${a.closed ? "Fixed. " : ""}${a.fix ? `Fix: ${a.fix}` : ""}${a.owner ? `   Owner: ${a.owner}` : ""}${a.by ? `   By: ${a.by}` : ""}`, { size: 8.5, color: a.closed ? C.ok : C.bad, gap: 0.8 });
    L.x -= 26; L.w += 26;
    L.y = Math.max(L.y, y0 + 6) + 1;
  });
  L.ensure(20); L.y += 6;
  doc.setDrawColor(...C.ink); doc.setLineWidth(0.3);
  const third = (L.w - 16) / 3;
  ["Signed", "Checked by", "Check-back"].forEach((label, i) => {
    const x = L.x + i * (third + 8);
    doc.line(x, L.y + 8, x + third, L.y + 8);
    doc.setFont(FONT, "normal"); doc.setFontSize(8.5); doc.setTextColor(...C.muted); doc.text(label, x, L.y + 12.5);
  });
  footer(doc, `${c.title}  ·  Venue Audit by Cellar Door Hospitality`);
  return doc.output("blob");
}

// Editable (fillable) PDF helpers
function field(doc, name, x, y, w, h, { multiline = false, size = 10 } = {}) {
  const J = window.jspdf;
  const t = new J.AcroFormTextField();
  t.fieldName = name; t.Rect = [x, y, w, h]; t.fontSize = size; t.multiline = multiline; t.value = "";
  doc.addField(t);
  doc.setDrawColor(...C.line); doc.setLineWidth(0.25);
  if (multiline) doc.rect(x, y, w, h); else doc.line(x, y + h, x + w, y + h);
}
function tick(doc, name, x, y) {
  const J = window.jspdf;
  const c = new J.AcroFormCheckBox();
  c.fieldName = name; c.Rect = [x, y, 4.2, 4.2]; c.appearanceState = "Off";
  doc.addField(c);
  doc.setDrawColor(...C.ink); doc.setLineWidth(0.3); doc.rect(x, y, 4.2, 4.2);
}
const label = (doc, text, x, y, size = 8) => { doc.setFont(FONT, "bold"); doc.setFontSize(size); doc.setTextColor(...C.muted); doc.text(text, x, y); };

async function pageTop(doc, L, title, sub, site) {
  await brandHeader(doc, L, site ? site.toUpperCase().slice(0, 40) : "SHIFT CARD");
  L.text(title, { font: SLAB, size: 18, gap: 0.5 });
  if (sub) L.text(sub, { size: 9.5, color: C.muted, gap: 2 });
}

function checklist(doc, L, items, prefix, cols = 1) {
  const colW = (L.w - (cols - 1) * 6) / cols;
  const rows = Math.ceil(items.length / cols);
  const lineH = cols > 1 ? 9 : 7;
  L.ensure(rows * lineH);
  const y0 = L.y;
  items.forEach((text, i) => {
    const col = Math.floor(i / rows), row = i % rows;
    const x = L.x + col * (colW + 6), y = y0 + row * lineH;
    tick(doc, `${prefix}_done_${i + 1}`, x, y + 0.4);
    doc.setFont(FONT, "normal"); doc.setFontSize(cols > 1 ? 8.5 : 9.5); doc.setTextColor(...C.ink);
    const lines = doc.splitTextToSize(text, colW - 8).slice(0, cols > 1 ? 2 : 1);
    lines.forEach((ln, k) => doc.text(ln, x + 6.5, y + 3.6 + k * 3.6));
  });
  L.y = y0 + rows * lineH + 1;
}

function ownerBlock(doc, L, prefix) {
  L.ensure(18); L.y += 2;
  const w = (L.w - 12) / 3;
  ["Owner", "Action before", "Check-back"].forEach((lab, i) => {
    const x = L.x + i * (w + 6);
    label(doc, lab.toUpperCase(), x, L.y + 3);
    field(doc, `${prefix}_${lab.toLowerCase().replace(/\W+/g, "_")}`, x, L.y + 4, w, 7);
  });
  L.y += 14;
}

function briefingPage(doc, L, prefix) {
  const top = L.y;
  const col = (L.w - 8) / 3;
  [["MANAGER ON DUTY", "manager"], ["SESSION", "session"], ["FORECAST", "forecast"]].forEach(([lab, n], i) => {
    const x = L.x + i * (col + 4);
    label(doc, lab, x, top + 3); field(doc, `${prefix}_${n}`, x, top + 4, col, 7);
  });
  L.y = top + 15;
  label(doc, "WHO'S ON", L.x, L.y + 3); L.y += 5;
  const cw = [L.w * 0.4, L.w * 0.3, L.w * 0.3 - 4];
  label(doc, "Name", L.x, L.y + 3, 7); label(doc, "Shift", L.x + cw[0] + 2, L.y + 3, 7); label(doc, "Role", L.x + cw[0] + cw[1] + 4, L.y + 3, 7);
  L.y += 3.5;
  for (let i = 1; i <= 8; i++) {
    let x = L.x;
    ["name", "shift", "role"].forEach((n, k) => { field(doc, `${prefix}_team_${n}_${i}`, x, L.y, cw[k] - 2, 6, { size: 9 }); x += cw[k] + 2; });
    L.y += 6.6;
  }
  L.y += 3;
  label(doc, "BOOKINGS AND THINGS TO KNOW", L.x, L.y + 3); field(doc, `${prefix}_bookings`, L.x, L.y + 4.5, L.w, 20, { multiline: true, size: 9 }); L.y += 27;
  label(doc, "EVENTS AND LOCAL TRADE", L.x, L.y + 3); field(doc, `${prefix}_events`, L.x, L.y + 4.5, L.w, 13, { multiline: true, size: 9 }); L.y += 20;
  const uw = [L.w * 0.6, L.w * 0.2 - 3, L.w * 0.2 - 3];
  [["UPSELL OF THE DAY", "upsell"], ["TARGET", "target"], ["SOLD", "sold"]].forEach(([lab, n], k) => {
    const x = L.x + (k === 0 ? 0 : k === 1 ? uw[0] + 3 : uw[0] + uw[1] + 6);
    label(doc, lab, x, L.y + 3); field(doc, `${prefix}_${n}`, x, L.y + 4, uw[k], 7);
  });
  L.y += 15;
  label(doc, "OTHER BUSINESS AND HANDOVER", L.x, L.y + 3); field(doc, `${prefix}_handover`, L.x, L.y + 4.5, L.w, 13, { multiline: true, size: 9 }); L.y += 20;
}

// A blank, editable pack of all six cards: one page each.
export async function blankCardsPdf({ site = "" }) {
  const doc = await newDoc("Shift cards (blank)");
  for (const [n, c] of CARDS.entries()) {
    if (n) doc.addPage();
    const L = layout(doc);
    await pageTop(doc, L, c.title, c.intro, site);
    const p = c.id;
    const w = (L.w - 8) / 3;
    [["DATE", "date"], ["SESSION", "session"], ["COMPLETED BY", "by"]].forEach(([lab, k], i) => {
      const x = L.x + i * (w + 4); label(doc, lab, x, L.y + 3); field(doc, `${p}_${k}`, x, L.y + 4, w, 7);
    });
    L.y += 15;
    if (c.incident) {
      label(doc, "WHAT HAPPENED", L.x, L.y + 3); field(doc, `${p}_what`, L.x, L.y + 4.5, L.w, 18, { multiline: true, size: 9 }); L.y += 25;
      label(doc, "WHAT WE OFFERED", L.x, L.y + 3); field(doc, `${p}_offered`, L.x, L.y + 4.5, L.w, 12, { multiline: true, size: 9 }); L.y += 19;
    }
    checklist(doc, L, c.items, p);
    L.y += 2;
    label(doc, "NOTES", L.x, L.y + 3); field(doc, `${p}_notes`, L.x, L.y + 4.5, L.w, 22, { multiline: true, size: 9 }); L.y += 29;
    ownerBlock(doc, L, p);
  }
  footer(doc, "Shift cards  ·  Venue Audit by Cellar Door Hospitality");
  return doc.output("blob");
}

// A blank, editable briefing sheet for each day of a week, with the briefing checklist.
export async function weekBriefingPdf({ start, site = "", h }) {
  const doc = await newDoc("Weekly briefing pack");
  const c = CARDS.find((x) => x.id === "briefing");
  // With no start date, the pack is undated (Monday to Sunday) for printing and reuse.
  const DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
  const d0 = start ? new Date(start + "T12:00:00") : null;
  for (let i = 0; i < 7; i++) {
    let day = DAYS[i], sub = "Date: ______________", p = day.toLowerCase();
    if (d0) {
      const d = new Date(d0); d.setDate(d0.getDate() + i);
      const iso = d.toISOString().slice(0, 10);
      day = d.toLocaleDateString("en-GB", { weekday: "long" }); sub = h.fmtDate(iso); p = iso.replace(/-/g, "");
    }
    if (i) doc.addPage();
    const L = layout(doc);
    await pageTop(doc, L, `${day} briefing`, sub, site);
    briefingPage(doc, L, p);
    label(doc, "COVER IN THE BRIEFING", L.x, L.y + 3); L.y += 5;
    checklist(doc, L, c.items, `${p}_brief`, 2);
    ownerBlock(doc, L, p);
  }
  footer(doc, `Weekly briefing pack${site ? `  ·  ${site}` : ""}  ·  Venue Audit by Cellar Door Hospitality`);
  return doc.output("blob");
}

// ───────────── P&L planner ─────────────

export async function pnlPdf({ plan: p, result: s, be, grid, year, cash, money, home }) {
  const doc = await newDoc("Profit and loss plan");
  const L = layout(doc);
  await brandHeader(doc, L, "P&L PLAN");
  const m = (x) => (x == null || !Number.isFinite(x) ? "—" : (x < 0 ? "−£" : "£") + Math.abs(Math.round(x)).toLocaleString("en-GB"));
  const pc = (x) => (s.salesTotal ? `${((x / s.salesTotal) * 100).toFixed(1)}%` : "—");
  const n = (v) => Number(v) || 0;
  const today = new Date().toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const DEAL = { fixed: "Fixed rent", turnover: "Rent as a % of sales", share: "Share of takings" };
  const R = (cells, right) => ({ startY: L.y, margin: { left: A4.m, right: A4.m, bottom: A4.m + 8 }, ...tableStyle(right), columnStyles: Object.fromEntries(right.map((c) => [c, { halign: "right" }])), ...cells });
  const next = (gap = 4) => { L.y = doc.lastAutoTable.finalY + gap; };

  L.text(p.name || "Profit and loss plan", { font: SLAB, size: 20, gap: 1 });
  L.text(`${DEAL[p.deal.type] || ""} · made ${today} · figures without VAT${p.vatRegistered ? " (VAT shown in the cash view)" : ""}`, { size: 10, color: C.muted, gap: 5 });

  const boxes = [
    ["Profit in a normal year", m(s.profit), `${m(s.profit / s.weeks)} a week · ${pc(s.profit)} of sales`, s.profit >= 0 ? C.ok : C.bad],
    ["Break-even sales", be == null ? "—" : `${m(be)} a week`, `Planned: ${m(s.salesTotal / s.weeks)} a week`, C.ink],
    ["Money needed to open", m(money.total), money.short ? `${m(money.short)} more than you have` : `You have ${m(money.have)}`, money.short ? C.bad : C.ink],
  ];
  const bw = (L.w - 8) / 3;
  boxes.forEach(([lbl, val, sub, col], i) => {
    const x = L.x + i * (bw + 4);
    doc.setDrawColor(...C.line); doc.setLineWidth(0.3); doc.roundedRect(x, L.y, bw, 22, 1.5, 1.5);
    doc.setFont(FONT, "bold"); doc.setFontSize(7.5); doc.setTextColor(...C.muted); doc.text(lbl.toUpperCase(), x + 3, L.y + 5);
    doc.setFont(SLAB, "normal"); doc.setFontSize(14); doc.setTextColor(...col); doc.text(val, x + 3, L.y + 13);
    doc.setFont(FONT, "normal"); doc.setFontSize(7.5); doc.setTextColor(...C.muted); doc.text(doc.splitTextToSize(sub, bw - 6)[0], x + 3, L.y + 18.5);
  });
  L.y += 28;

  L.heading("Sales in a normal week");
  doc.autoTable(R({ head: [["Line", "Sales a week", "GP", ...(p.vatRegistered ? ["VAT on sales"] : [])]],
    body: [...p.sales.map((l) => [l.label || "Sales", m(n(l.weekly)), `${n(l.gp)}%`, ...(p.vatRegistered ? [`${n(l.vat)}%`] : [])]),
      [{ content: "Total", styles: { fontStyle: "bold" } }, { content: m(s.salesTotal / s.weeks), styles: { fontStyle: "bold" } }, `${s.salesTotal ? ((1 - p.sales.reduce((t, l) => t + n(l.weekly) * (1 - n(l.gp) / 100), 0) / (s.salesTotal / s.weeks)) * 100).toFixed(1) : 0}%`, ...(p.vatRegistered ? [""] : [])]] }, [1, 2, 3]));
  next();
  const staffLines = (p.staff.lines || []).filter((l) => n(l.hours));
  if (staffLines.length) {
    L.heading("Staff");
    doc.autoTable(R({ head: [["Role", "Hours a week", "Pay an hour", "People"]], body: staffLines.map((l) => [l.role || "Staff", String(n(l.hours)), `£${n(l.rate).toFixed(2)}`, String(n(l.people))]) }, [1, 2, 3]));
    next(2);
    L.text(`Cost for the year ${m(s.staff.total)}, including ${p.staff.holiday ? "holiday pay, " : ""}employer NI${p.staff.ea ? " less the Employment Allowance" : ""}${p.staff.pension ? " and pension" : ""}. Real cost of an hour: £${s.staff.perHour.toFixed(2)}.`, { size: 9, gap: 4 });
  }

  L.heading("Profit and loss in a normal year");
  const row = (label, v, bold = false, indent = false) => [{ content: (indent ? "   " : "") + label, styles: bold ? { fontStyle: "bold" } : {} }, { content: m(v), styles: bold ? { fontStyle: "bold" } : {} }, m(v / s.weeks), pc(v)];
  doc.autoTable(R({ head: [["", "Year", "Week", "% of sales"]], body: [
    ...s.lines.map((l) => row(l.label || "Sales", l.sales, false, true)),
    row("Sales (without VAT)", s.salesTotal, true),
    ...(s.share ? [row(`Your share (${n(p.deal.share)}%)`, s.income, true)] : []),
    ...(s.cogs ? s.lines.filter((l) => l.cost).map((l) => row(`Cost of ${(l.label || "sales").toLowerCase()}`, l.cost, false, true)) : []),
    row("Gross profit", s.gross, true),
    ...(s.staff.total ? [row("Staff (pay, holiday, NI, pension)", s.staff.total)] : []),
    ...s.costs.filter((c) => c.value).map((c) => row(c.label || "Cost", c.value, false, true)),
    ...(s.card ? [row("Card and bank charges", s.card, false, true)] : []),
    row(s.share ? "Profit before the fee" : "Profit before rent", s.beforeRent, true),
    ...(s.rent ? [row(s.share ? "Fee to the company" : "Rent", s.rent)] : []),
    ...(s.interest ? [row("Loan interest", s.interest)] : []),
    row("Net profit (before owners' pay and tax)", s.profit, true),
    ...(s.loan.capital ? [row("Loan paid back (capital)", s.loan.capital), row("Left after loan repayments", s.afterLoan, true)] : []),
  ] }, [1, 2, 3]));
  next();

  L.ensure(60);
  L.heading("What if sales or GP are different?");
  L.text("Profit for the year. Staff hours stay the same. Across: GP up or down in percentage points. Down: weekly sales.", { size: 8.5, color: C.muted });
  const weekly = s.salesTotal / s.weeks;
  doc.autoTable(R({ head: [["Weekly sales", ...grid[0].cells.map((c) => (c.gp === 0 ? "Plan GP" : `${c.gp > 0 ? "+" : "−"}${Math.abs(c.gp)} pts`))]],
    body: grid.map((r) => [`${r.sales === 0 ? "Plan" : `${r.sales > 0 ? "+" : "−"}${Math.abs(r.sales)}%`}  ${m(weekly * (1 + r.sales / 100))}`, ...r.cells.map((c) => ({ content: m(c.profit), styles: { textColor: c.profit >= 0 ? C.ink : C.bad, fontStyle: r.sales === 0 && c.gp === 0 ? "bold" : "normal" } }))]) }, [1, 2, 3, 4, 5]));
  next();

  L.ensure(110);
  L.heading("The first year, month by month");
  L.text(`With the seasons and the slow start. First-year profit ${m(year.profit)} (a normal year: ${m(s.profit)}).`, { size: 9 });
  doc.autoTable(R({ head: [["Month", "Sales", "Profit", ...(p.vatRegistered ? ["VAT due", "VAT paid"] : []), "Bank at month end"]],
    body: year.rows.map((r, i) => [r.label, m(r.sales), { content: m(r.profit), styles: { textColor: r.profit < 0 ? C.bad : C.ink } }, ...(p.vatRegistered ? [m(r.vatNet), cash.rows[i].vatPaid ? m(cash.rows[i].vatPaid) : "—"] : []), { content: m(cash.rows[i].balance), styles: { fontStyle: "bold", textColor: cash.rows[i].balance < 0 ? C.bad : C.ink } }]) },
    p.vatRegistered ? [1, 2, 3, 4, 5] : [1, 2, 3]));
  next(3);
  L.text(`Start: ${m(cash.opening)} in the bank after ${m(cash.startup)} of start-up costs. Lowest month end ${m(cash.low.balance)} (${cash.low.label}).${p.vatRegistered ? ` ${m(cash.vatOwed)} of VAT still to pay after month 12.` : ""}`, { size: 9, style: "bold", gap: 4 });

  L.ensure(70);
  L.heading("Money to open");
  doc.autoTable(R({ body: [...p.startup.filter((x) => n(x.amount)).map((x) => [x.label || "Start-up cost", m(n(x.amount))]),
    ...(money.stock ? [["Opening stock", m(money.stock)]] : []), ["Extra to get through the lowest point", m(money.buffer)],
    [{ content: "Money needed to open", styles: { fontStyle: "bold" } }, { content: m(money.total), styles: { fontStyle: "bold" } }],
    ["Own money", m(n(p.funding.own))], ["Loan", m(n(p.funding.loan))], ...(s.loan.payment ? [["Loan repayments", `${m(s.loan.payment)} a month`]] : [])] }, [1]));
  next();

  if (home.profit > 0) {
    L.ensure(62);
    L.heading("Owners' take-home (estimate)");
    const rows = home.structure === "sole"
      ? [["Set up as", `Self-employed${home.count > 1 ? `, ${home.count} partners` : ""}`], ["Profit share each", m(home.share)], ["Income tax", m(-home.incomeTax)], ["Class 4 National Insurance", m(-home.ni)], [{ content: "Take-home each", styles: { fontStyle: "bold" } }, { content: m(home.each), styles: { fontStyle: "bold" } }]]
      : [["Set up as", `Limited company, ${home.count} director${home.count > 1 ? "s" : ""}`], ["Salary each", m(home.salary)], ["Corporation Tax", m(-home.ct)], ["Kept in the company", m(home.retained)], ["Dividends each", m(home.dividends)], ["Tax and NI each (salary and dividends)", m(-(home.salaryTax + home.eeNi + home.dividendTax))], [{ content: "Take-home each", styles: { fontStyle: "bold" } }, { content: m(home.each), styles: { fontStyle: "bold" } }]];
    doc.autoTable(R({ body: rows }, [1]));
    next();
  }
  L.text("A planning estimate made with the free P&L planner from Cellar Door Hospitality. It isn't financial or tax advice: ask an accountant to check it before you sign a lease, tenancy or agreement. Tax rates are for 2026/27 (England, Wales and Northern Ireland).", { size: 8, color: C.muted });
  footer(doc, `${p.name || "P&L plan"}  ·  P&L planner by Cellar Door Hospitality`);
  return doc.output("blob");
}
