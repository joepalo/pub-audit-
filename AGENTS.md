# Pub Audit: rules for AI agents and contributors

Read this before changing anything. It applies to Claude, Codex, Antigravity and people.

## What this is

A free pub audit app for independent pubs in England and Wales, live at https://audit.cellardoorhospitality.co.uk. It's a static Progressive Web App: plain HTML, CSS and JavaScript modules with no build step and no server. GitHub Pages deploys `main` automatically, usually within a minute or two of a push. The Android app (Google Play) is a Trusted Web Activity that opens this site, so changes here reach Android too.

Owner: Joe Palombella, Cellar Door Hospitality.

## Non-negotiables

1. **No real company data.** Nothing from any employer or pub: no names, figures, forms, wording, scoring or logos. Company documents may only be used to spot missing topics; write every check in your own words from public law and guidance. Sample data is fictional ("The Fox & Lantern (sample)").
2. **Privacy promise.** All user data stays on the device (IndexedDB for audits and photos; localStorage for settings, shift cards, GP list, tronc team). No analytics, tracking, cookies, accounts, third-party scripts or network calls with user data. If that ever changes, the privacy page on cellardoorhospitality.co.uk/privacy/ must change first.
3. **Legal accuracy.** Every check has `kind`: `law` (legal requirement, with the law named in `ref`), `gp` (good practice) or `std` (pub standard: guest experience). Only `law` checks can be `critical`. Use `nation` E, W or EW. Check current law on GOV.UK, legislation.gov.uk, the FSA or the HSE before adding or changing a legal check, and update `LAST_REVIEWED` in `js/questions.js`.
4. **Never commit secrets.** The Android signing key and passwords live only on Joe's PC. `.well-known/assetlinks.json` holds public fingerprints only.

## Layout

| Path | What |
|---|---|
| `index.html` | Shell, SEO tags, structured data |
| `js/app.js` | Router (hash routes), screens, backup/restore, PDF buttons |
| `js/questions.js` | The question bank, areas, quick-check flags, sources |
| `js/scoring.js` | Audit types, scope, scoring, actions, comparisons (pure, tested) |
| `js/tools.js` / `js/toolsui.js` | GP and tronc maths (pure, tested) and screens |
| `js/cards.js` / `js/cardsui.js` | Shift cards (definitions, pure helpers) and screens |
| `js/pdf.js` | PDFs made on the device with jsPDF (`vendor/`, MIT) |
| `js/db.js` | IndexedDB; backup import is all-or-nothing |
| `js/sample.js` | Fictional sample audits |
| `sw.js` | Service worker: offline cache |
| `tests/` | Node unit tests |

## Workflow

1. Fetch the current remote first. Someone else may have pushed. Use an isolated task branch.
2. Make the change. Keep the code style: small functions, no frameworks, no new dependencies unless there's no reasonable alternative.
3. Run `npm test` (Node's built-in test runner). Add tests for new logic in the pure modules.
4. **If you change any file the app loads, bump `CACHE` in `sw.js`** (e.g. `pub-audit-v16` to `v17`) and add any new file to `SHELL`. Otherwise phones keep the old version.
5. Check it in a phone-sized browser (390 px wide, and 320 px for tables). Nothing should scroll sideways.
6. Commit with a clear message saying what changed and why, then open a pull request from your task branch; merge only with Joe's release approval.

## Design rules (brand: Cellar Door Hospitality)

- "Loud outside, calm inside": the brand is bold on the website and the app header; screens inside are calm and readable.
- Colours: ink `#1C1F24`, paper `#F4ECDD`, mustard `#F2BC42`, pink `#C84B7A` (text `#8C2852`), orange `#EE7D2C`. Status colours are separate: OK `#2C6B45`, warning `#8A5300`, danger `#C4261A`.
- Fonts (self-hosted, OFL): Alfa Slab One for headings, Work Sans for everything else. No other font services.
- Touch targets at least 44 × 44 px. WCAG AA contrast. Answer buttons use `aria-pressed`; status messages use live regions.
- Writing: plain UK English, sentence case, short sentences, no jargon or hype. Say what the user can do, not what the code does.

## Coordinated development
Before starting, read the current private coordination materials supplied by Joe, claim the scoped task, fetch the current remote, and use a separate branch/worktree. Never modify another agent's assigned files or shared checkout. Publish a uniquely named dated handover with base SHA, branch, changes, tests, gaps and next action; use issues and pull requests for review. Do not expose private coordination details in public repositories. Do not merge or push public release changes to main without Joe's explicit approval for that release. No force pushes or destructive resets. If coordination materials are inaccessible, ask Joe or Francois for the current task scope rather than guessing.
