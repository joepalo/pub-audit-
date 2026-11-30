// Shift cards: quick tick-lists for the moments that make or break a session.
// Not scored like an audit. Anything not done becomes an action with an owner.

export const CARDS = [
  {
    id: "opening", title: "The opening walk", short: "Opening walk",
    intro: "Start outside and follow the guest journey all the way to the first order.",
    items: [
      "Online hours and today's listings are correct",
      "Frontage is clean, lit and inviting from the road and car park",
      "Entrance and accessible route are clear and safe",
      "First impression inside: light, music, smell and temperature suit the session",
      "Bar is set: fonts, glassware, garnishes, ice, tills and float ready",
      "Draught tasted and ready to sell",
      "Menus clean and current, and unavailable items known",
      "Toilets clean, stocked and working",
      "Garden and outside areas opened for the weather",
      "Fire exits clear and safety checks done",
      "Every guest area has a named owner for the session",
    ],
  },
  {
    id: "briefing", title: "The session briefing", short: "Briefing",
    intro: "Five minutes before each session. Fill in today's sheet, then go through each point and flag anything the team needs to watch.",
    sheet: true,
    items: [
      "Today's bookings, groups and access needs shared",
      "One food and one drink tasted or talked through",
      "Allergen process and today's unavailable items confirmed",
      "Roles agreed: door, bar, floor, garden, toilets, welcome",
      "Events, matches or offers guests will ask about",
      "Today's focus, and what good looks like",
      "Expected pressure (peak, weather, shortages) and the plan",
      "Thanks and recognition from the last shift",
      "Who can authorise a recovery, and when to escalate",
    ],
  },
  {
    id: "peak", title: "The peak-hour reset", short: "Peak reset",
    intro: "Protect the guest experience while the pub is moving fastest.",
    items: [
      "Arrivals acknowledged quickly, and queues understood",
      "Best people in the busiest spots",
      "Waits and availability explained before ordering",
      "Glassware, ice, cutlery and condiments ahead of demand",
      "Tables cleared and reset; floors and routes safe",
      "Toilets checked during the rush",
      "Music, screens, lights and temperature still right for the room",
      "Queues not blocking entrances or accessible routes",
      "Kitchen and floor agree the real pace",
      "Problems owned and put right",
      "Next session being prepared before this one ends",
    ],
  },
  {
    id: "event", title: "Event and match day", short: "Event day",
    intro: "Make the occasion feel deliberate, from the first post to the last glass.",
    items: [
      "Clear purpose, audience and sales plan",
      "Listings, times, prices and age limits correct",
      "Licensing, capacity, door staff and neighbours covered",
      "Stock, menu and service points ready for the expected trade",
      "Team covers arrival, peak, breaks and exit",
      "Screens, sound or performer space tested",
      "Back-up plan for weather, delays or cancellation",
      "Someone owns photos and permissions",
      "Next event ready to promote before this one ends",
      "Sales, feedback and lessons to be reviewed afterwards",
    ],
  },
  {
    id: "close", title: "Clean close, calm open", short: "Close",
    intro: "A few minutes sorting the small stuff tonight saves a scramble at the next opening.",
    items: [
      "Warm, unhurried goodbyes",
      "Frontage, garden and smoking areas cleared",
      "Bar, cellar, coffee and kitchen closed down to standard",
      "Toilets and guest routes left clean",
      "Waste separated and hazards removed",
      "Shortages, faults, incidents and complaints written down",
      "Tomorrow's bookings and changes handed over",
      "Online hours checked for tomorrow",
      "One win and one improvement noted",
      "Building secure: doors, windows, alarm and cash",
    ],
  },
  {
    id: "recovery", title: "Service recovery", short: "Recovery",
    intro: "When service goes wrong, sort the guest out properly and note what happened. One card per incident.",
    incident: true,
    items: [
      "Listened without interrupting",
      "Acknowledged how it affected the guest",
      "Owned the next step, without passing them around",
      "Checked the facts and explained honestly",
      "Offered a fair fix within your authority",
      "Gave a realistic time, and updated before it ran out",
      "Checked back after the fix",
      "Thanked the guest for telling us",
      "Recorded the cause",
      "Shared the lesson at the next briefing, without blame",
    ],
  },
];

export const SESSIONS = ["Morning", "Lunch", "Afternoon", "Evening", "Late", "All day"];

export const cardById = (id) => CARDS.find((c) => c.id === id);

// A new, empty record for a card.
export function newRecord(cardId, { date, site = "", by = "", uid }) {
  const c = cardById(cardId);
  const r = { id: uid, card: cardId, date, site, by, session: "", checks: {}, actions: {}, created: Date.now() };
  if (c?.sheet) Object.assign(r, { forecast: "", team: Array.from({ length: 6 }, () => ({ name: "", shift: "", role: "" })), bookings: "", events: "", upsell: "", target: "", sold: "", handover: "", handoverOwner: "" });
  if (c?.incident) Object.assign(r, { time: "", table: "", what: "", offered: "", cost: "" });
  return r;
}

// Progress: done / not done / N/A, and the actions still open.
export function cardSummary(record) {
  const c = cardById(record.card);
  const states = (c?.items || []).map((_, i) => record.checks?.[i] || "");
  const done = states.filter((s) => s === "done").length;
  const na = states.filter((s) => s === "na").length;
  const notDone = states.map((s, i) => (s === "no" ? i : -1)).filter((i) => i >= 0);
  const open = notDone.filter((i) => !record.actions?.[i]?.closed);
  return { total: states.length, done, na, answered: states.filter(Boolean).length, notDone, open, complete: states.every(Boolean) };
}
