# Pub Audit

A front and back of house pub audit for England and Wales, built by Cellar Door Hospitality.

**Live at [audit.cellardoorhospitality.co.uk](https://audit.cellardoorhospitality.co.uk)**

## What it does

- **181 checks across 24 sections**, from the street outside to the cellar, kitchen, fire safety, HR, letting rooms and the guest experience (Good Pub Standards).
- **Audit the whole site or just part of it.** Pick Full site, Front or Back of house, Food safety, Licensing and alcohol, Health, safety and fire, People and HR, Guest experience, Legal compliance, or choose your own sections. A "legal checks only" switch works with any of them, and you can change what's included part-way through without losing answers.
- **Progress over time.** Each audit is compared with the last one for the same pub: score change, section by section changes, what's been fixed, repeat issues and new issues. A history page charts the score over time.
- **Try it in seconds.** "Try a sample audit" loads two made-up audits of a fictional pub, a month apart, with photos, a critical issue and an action plan. One tap removes them.
- **Private by design.** Everything is stored only in the browser on the device you use (IndexedDB). There are no accounts and no server, and nothing is sent anywhere. The app explains this on the home screen, nudges you to add it to your home screen, and reminds you to download a backup if you haven't in 30 days.
- **The law and guidance behind every check.** Each one is marked as a legal requirement, good practice or a pub standard, cites its source (Licensing Act 2003, the Fire Safety Order, food hygiene regulations, HSE guidance and others), and says what good looks like.
- **England and Wales.** Choose the country and the audit adjusts. Wales adds the mandatory food hygiene rating display, the 65p minimum unit price and its workplace recycling rules. England adds voluntary hygiene rating display and Simpler Recycling.
- **Scores** by section, by front and back of house, and overall. A failed **critical** item, such as a blocked fire exit or a fridge above 8°C, overrides the score, so a pub can't look "Good" while something dangerous is happening.
- **Photos** on any check, taken with the phone camera and compressed before saving.
- **An action plan built automatically** from every No or Partly answer. Deadlines are set by risk: critical items immediately, legal items within 7 days, good practice within 30. Owners, dates and status can all be edited, and you can add your own actions.
- **PDF reports** made on the phone: the full report with scores, findings, photos and sign-off lines, or just the action plan to hand to the team.
- **Tools:** a GP calculator for food and drinks, a tronc calculator with the tipping law rules, and six shift cards (opening, briefing, peak, event, close, recovery) with blank editable PDF versions.
- **Private by design.** Audits and photos are stored only on the device, using IndexedDB. Nothing is uploaded. A backup file can be downloaded and restored.
- **Works offline** once it's been opened, so it still works in a cellar with no signal. It can be added to the home screen like an app.

## How it's built

Plain HTML, CSS and JavaScript modules, with no frameworks and no build step.

| File | What it does |
| --- | --- |
| `js/questions.js` | The question bank: every check, its law or guidance, and its default action |
| `js/scoring.js` | Scores, the critical-fail rule and action plan logic (pure functions, tested) |
| `js/db.js` | Storage on the device, photo compression, backup and restore |
| `js/app.js` | The screens |
| `sw.js` | Offline support |

Run the tests with Node 18 or newer: `npm test`. Run it locally with any static server, for example `npx serve .`

## Keeping the law up to date

`js/questions.js` records when it was last reviewed (`LAST_REVIEWED`). Review it at least every six months, and whenever the law changes, for example a change to the minimum unit price or new licensing rules.

## Important

This is guidance, not legal advice. Always check the premises licence conditions and local authority advice. The question bank was written from public sources only (legislation.gov.uk, the FSA, HSE, GOV.UK and gov.wales) and contains no data from any employer.

© 2026 Joe Palombella, Cellar Door Hospitality. All rights reserved.

## Brand

Styled with the Cellar Door Hospitality identity ("Hatch"): Alfa Slab One and Work Sans (both SIL OFL, self-hosted in `fonts/` so it works offline), a mustard, pink, orange, ink and paper palette, the off-register shadow on primary buttons and the hatch stripes under the header. Status colours (green, amber, red) are kept separate from the brand colours.
