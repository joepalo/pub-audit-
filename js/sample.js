// Two made-up audits of a fictional pub, a month apart, so someone trying the
// app can see a part-finished audit, a critical issue, actions, a report and
// progress since the last visit. Nothing here is real data.
import { sections } from "./questions.js";
import { scopeFor, scopedSections, questionsFor, buildActions } from "./scoring.js";

export const SAMPLE_SITE = "The Fox & Lantern (sample)";

const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

// Everything not listed is "Yes". Sections in `skip` are left unanswered.
const EARLIER = {
  "kit-01": ["no", "Walk-in fridge reading 11°C at 10am. Engineer called, high-risk food moved to the reach-in fridge."],
  "fir-07": ["no", "Kitchen fire door wedged open with a stool."],
  "fsm-03": ["no", "Diary not filled in for five days last week."],
  "all-04": ["no", "No allergen flag on the till. Allergy orders passed on verbally."],
  "ser-04": ["no", "Portable appliance checks overdue since August."],
  "kit-06": ["partial", "Two tubs of coleslaw in the walk-in with no date label."],
  "cel-04": ["partial", "Line cleaning missed one week out of the last four."],
  "exp-01": ["partial", "Two tables waited over three minutes during the lunch rush."],
  "cus-01": ["partial", "Gents out of paper towels at 1pm. Toilet check sheet not signed since 11am."],
  "out-03": ["partial", "Smoking area ashtrays full from the night before."],
  "bar-12": ["partial", "Three chipped pint glasses found on the back bar."],
  "hs-08": ["partial", "Kitchen porter in trainers."],
  "res-03": ["partial", "Refusals log used, but nothing written in for two weeks."],
  "peo-06": ["partial", "Induction checklist missing for two new starters."],
  "sec-07": ["partial", "Bin lids left open in the yard."],
  "hs-02": ["no", "Risk assessments last reviewed in 2024. Nothing for the new pizza oven."],
  "fir-06": ["no", "No fire drill recorded this year."],
  "fsm-04": ["partial", "Two kitchen staff without a food hygiene certificate on file."],
  "kit-08": ["partial", "Cleaning schedule not signed off at the weekend. Grease build-up behind the fryers."],
  "kit-04": ["partial", "Probe wipes ran out. Probe not cleaned between uses."],
  "all-05": ["partial", "One new server couldn't explain what to do if a guest has a reaction."],
  "cel-03": ["partial", "Cellar at 15°C. Cooling fan filter blocked."],
  "exp-04": ["partial", "Two staff without name badges."],
  "lic-07": ["partial", "TV licence in place, but the music licence renewal is overdue."],
  "ser-03": ["partial", "Electrical report (EICR) has a C2 item still open from March."],
  "cus-05": ["na", "No baby changing on site."],
  "fsm-09": ["partial", "Fridge 3 was over 8°C on Tuesday. Food was moved, but nothing was written down."],
  "fsm-14": ["na", "Independent pub, under 250 employees."],
};
const LATEST = {
  "fir-02": ["no", "Rear fire exit blocked by empty kegs after Saturday's delivery. Cleared during the audit; empties need a set place."],
  "kit-01": ["yes", "Walk-in now at 3°C. New compressor fitted on 12 November."],
  "fir-07": ["yes", "Door closer fitted to the kitchen fire door."],
  "all-04": ["partial", "Allergy button now on the till, but the server didn't use it on a test order."],
  "cel-04": ["partial", "Cleaned weekly, but one record not signed."],
  "exp-01": ["partial", "Better, but one table waited about two minutes at 1pm."],
  "out-07": ["partial", "Hanging baskets by the front door need watering."],
  "kit-12": ["partial", "Two open bags of flour on the dry store floor."],
  "hs-02": ["partial", "Reviewed in November, but the pizza oven risk assessment is still a draft."],
  "exp-04": ["partial", "Name badges ordered, not arrived yet."],
  "cus-05": ["na", "No baby changing on site."],
  "fsm-08": ["partial", "Probe checked each week, but last week's result wasn't recorded."],
  "fsm-14": ["na", "Independent pub, under 250 employees."],
};

function answersFrom(map, secs, nation, skip = []) {
  const answers = {};
  for (const s of secs) {
    if (skip.includes(s.id)) continue;
    for (const q of questionsFor(s, nation)) {
      const [answer, note] = map[q.id] || ["yes"];
      answers[q.id] = note ? { answer, note } : { answer };
    }
  }
  return answers;
}

// A simple drawn picture so the photo features can be seen. Labelled as a sample.
async function samplePhoto(label, colour) {
  const c = document.createElement("canvas");
  c.width = 800; c.height = 600;
  const g = c.getContext("2d");
  g.fillStyle = colour; g.fillRect(0, 0, 800, 600);
  g.fillStyle = "rgba(255,255,255,.15)";
  for (let i = 0; i < 6; i++) g.fillRect(60 + i * 120, 220 + (i % 2) * 40, 90, 260);
  g.fillStyle = "#fff"; g.font = "bold 44px system-ui, sans-serif"; g.textAlign = "center";
  g.fillText("Sample photo", 400, 110);
  g.font = "30px system-ui, sans-serif"; g.fillText(label, 400, 160);
  return new Promise((r) => c.toBlob(r, "image/jpeg", 0.8));
}

export async function createSamples(db, today) {
  const nation = "E";
  const scope = scopeFor("full");
  const secs = scopedSections(sections, scope, nation);
  const base = { site: SAMPLE_SITE, auditor: "Sample auditor", manager: "Sam (sample)", nation, scope, sample: true };

  const earlierDate = addDays(today, -35);
  const earlier = { ...base, id: "sample-earlier", date: earlierDate, created: 1, answers: answersFrom(EARLIER, secs, nation) };
  earlier.actions = buildActions(secs, earlier.answers, nation, earlierDate).map((a) => ({
    ...a, owner: a.critical ? "GM" : "Duty manager",
    status: ["cel-04", "exp-01", "all-04"].includes(a.qid) ? "in-progress" : "done",
  }));

  const latest = { ...base, id: "sample-latest", date: today, created: 2, answers: answersFrom(LATEST, secs, nation, ["people", "security"]) };
  latest.actions = buildActions(secs, latest.answers, nation, today).map((a) => ({
    ...a,
    owner: { "fir-02": "GM", "kit-12": "Head chef", "all-04": "FOH manager" }[a.qid] || "",
    status: a.qid === "kit-12" ? "in-progress" : "open",
  }));
  latest.actions.push({ id: "act-sample-custom", section: "Added by auditor", issue: "Staff room fridge needs a deep clean", action: "Empty, clean and defrost the staff fridge; add it to the weekly cleaning rota", owner: "Duty manager", due: addDays(today, 14), status: "open", priority: "custom", notes: "" });

  await db.saveAudit(earlier);
  await db.saveAudit(latest);
  await db.savePhoto({ id: "photo-sample-1", auditId: latest.id, qid: "fir-02", blob: await samplePhoto("Rear fire exit", "#7a2f1d"), created: 1 });
  await db.savePhoto({ id: "photo-sample-2", auditId: latest.id, qid: "kit-12", blob: await samplePhoto("Dry store", "#5d5a3c"), created: 2 });
  await db.savePhoto({ id: "photo-sample-3", auditId: earlier.id, qid: "kit-01", blob: await samplePhoto("Walk-in fridge at 11°C", "#2f4f6f"), created: 3 });
  return latest.id;
}
