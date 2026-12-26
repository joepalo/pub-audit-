// From the app root run node checks/offline.cjs with Playwright and Chrome available.
// This uses a temporary browser profile, a random loopback port and synthetic backups.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");
const { once } = require("node:events");
const { test, before, after } = require("node:test");

const types = { js: "text/javascript", html: "text/html", css: "text/css", woff2: "font/woff2", ttf: "font/ttf", png: "image/png", svg: "image/svg+xml", webmanifest: "application/manifest+json" };
const server = http.createServer((req, res) => {
  const file = req.url === "/" ? "index.html" : req.url.slice(1);
  const type = types[path.extname(file).slice(1)];
  if (!type || !/^(?:(?:js|css|vendor|fonts|fonts\/pdf|img)\/)?[\w.-]+$/.test(file) || !fs.existsSync(file)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": type });
  res.end(fs.readFileSync(file));
});
let browser, origin;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
  browser = await chromium.launch({ channel: "chrome", args: ["--mute-audio"] });
});
after(async () => { await browser?.close(); server.close(); });

async function offline(t, width = 320) {
  const context = await browser.newContext({ viewport: { width, height: 810 } });
  t.after(() => context.close());
  await context.route("**/*", r => new URL(r.request().url()).origin === origin ? r.continue() : r.abort());
  const page = await context.newPage();
  page.setDefaultTimeout(3500);
  const errors = [];
  page.on("pageerror", e => errors.push(e.name));
  await page.goto(origin);
  // Production auto-registers over HTTPS. On HTTP loopback register the same worker explicitly.
  await page.evaluate(async () => {
    await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
  });
  await page.waitForFunction(() => navigator.serviceWorker.controller);
  await context.setOffline(true);
  assert.ok((await page.reload()).fromServiceWorker());
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  await page.locator("a[href='#/new']").waitFor();
  return { page, errors };
}

async function actionPlan(t) {
  const { page, errors } = await offline(t);
  await page.locator("a[href='#/new']").click();
  await page.locator("[name=site]").fill("Test Inn");
  await page.locator("#newForm button[type=submit]").click();
  await page.locator("a[href$='/actions']").click();
  await page.locator("#addAct").click();
  const owner = page.locator("[name=owner]");
  await owner.waitFor();
  await page.evaluate(() => {
    const put = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function (...args) {
      if (this.name !== "audits" || !window.nextFault) return put.apply(this, args);
      const fault = window.nextFault;
      window.nextFault = null;
      if (fault === "reject") throw new DOMException("Synthetic quota", "QuotaExceededError");
      const request = put.apply(this, args);
      const tx = this.transaction;
      if (fault === "abort") request.onsuccess = () => tx.abort();
      if (fault === "hold") tx.addEventListener("complete", e => {
        e.stopImmediatePropagation();
        window.releaseWrite = () => tx.oncomplete(e);
      });
      return request;
    };
  });
  const fault = kind => page.evaluate(k => { window.nextFault = k; }, kind);
  const state = page.locator("#saveState");
  const status = text => page.waitForFunction(s => document.getElementById("saveState").textContent === s, text);
  return { page, owner, state, errors, status, fault };
}

for (const kind of ["reject", "abort"]) {
  test("action edit " + kind + " remains unsaved and can be retried offline", async t => {
    const { page, owner, state, errors, status, fault } = await actionPlan(t);
    await fault(kind);
    await owner.fill("Test owner");
    await page.waitForFunction(() => !window.nextFault);
    await page.waitForFunction(() => !document.querySelector("#saveState").textContent.includes("Saving"));
    const stored = await page.evaluate(async () => (await (await import("/js/db.js")).listAudits())[0].actions[0].owner);
    assert.equal(stored, "");
    assert.match(await state.textContent(), /not saved/i);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
    assert.equal(await owner.inputValue(), "Test owner");
    const retry = page.getByRole("button", { name: "Retry" });
    await retry.focus();
    await page.keyboard.press("Enter");
    await status("Saved");
    await page.reload();
    assert.equal(await owner.inputValue(), "Test owner");
    assert.deepEqual(errors, []);
  });
}

test("late completion cannot clear a newer failed edit", async t => {
  const { page, owner, state, errors, status, fault } = await actionPlan(t);
  await fault("hold");
  await owner.fill("Older");
  await page.waitForFunction(() => window.releaseWrite !== undefined);
  assert.match(await state.textContent(), /Saving/);
  await fault("reject");
  await owner.fill("Newest");
  await page.waitForFunction(() => !window.nextFault);
  await page.evaluate(() => window.releaseWrite());
  assert.match(await state.textContent(), /not saved/i);
  await owner.fill("Final");
  await status("Saved");
  await page.reload();
  assert.equal(await owner.inputValue(), "Final");
  assert.deepEqual(errors, []);
});

const photo = id => ({ id, qid: "outside-1", created: 1, data: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=" });
const audit = (id, ...ids) => ({ id, site: "Test " + id, date: "2026-01-02", nation: "W", answers: {}, actions: [], photos: ids.map(photo) });

async function restore(page, audits, fail = false) {
  await page.locator("a[href='#/backup']").last().click();
  const buffer = Buffer.from(JSON.stringify({ app: "pub-audit", version: 1, audits }));
  await page.locator("#imp").setInputFiles({ name: "fixture.json", mimeType: "application/json", buffer });
  if (fail) {
    await page.waitForFunction(() => !document.getElementById("imp")?.value);
    assert.match(await page.locator("#toast").textContent(), /failed|damaged|not restored/i);
  } else await page.locator("a[href='#/new']").waitFor();
}

async function backup(page) {
  if (!await page.locator("#exp").count()) await page.locator("a[href='#/backup']").last().click();
  const file = page.waitForEvent("download");
  await page.locator("#exp").click();
  const data = JSON.parse(fs.readFileSync(await (await file).path(), "utf8"));
  assert.equal(data.app, "pub-audit");
  return data.audits.sort((a,b) => a.id.localeCompare(b.id));
}

test("restore replaces A with B, preserves unrelated photos and also supports zero photos", async t => {
  const { page, errors } = await offline(t, 390);
  const other = audit("other", "C");
  await restore(page, [audit("one", "A"), other]);
  await restore(page, [audit("one", "B")]);
  await page.reload();
  assert.deepEqual(await backup(page), [audit("one", "B"), other]);
  await page.locator("a.back").click();
  await restore(page, [audit("one")]);
  assert.deepEqual(await backup(page), [audit("one"), other]);
  assert.deepEqual(errors, []);
});

test("a conflicting photo ID cannot overwrite an unrelated audit", async t => {
  const { page, errors } = await offline(t);
  const original = [audit("one", "A"), audit("other", "C")];
  await restore(page, original);
  await restore(page, [{ ...audit("one", "C"), site: "Changed" }], true);
  const restored = await backup(page);
  assert.deepEqual(restored, original);
  assert.deepEqual(errors, []);
});

test("failed section flush keeps the note and supports a retry before leaving", async t => {
  const { page, errors, fault, status } = await actionPlan(t);
  await page.locator("a.back").click();
  await page.locator(".section-row").first().click();
  const note = page.locator("textarea[data-q]").first();
  await fault("reject");
  await note.fill("Test note");
  await page.locator("a.back").click();
  await page.waitForFunction(() => !window.nextFault);
  assert.match(await page.locator("#saveState").textContent(), /not saved/i);
  assert.equal(await note.inputValue(), "Test note");
  await page.getByRole("button", { name: "Retry" }).click();
  await status("Saved");
  await page.reload();
  assert.equal(await note.inputValue(), "Test note");
  assert.deepEqual(errors, []);
});

test("failed addition stays editable and does not duplicate the action on retry", async t => {
  const { page, errors, fault, status } = await actionPlan(t);
  await fault("reject");
  await page.locator("#addAct").click();
  await page.waitForFunction(() => !window.nextFault);
  assert.match(await page.locator("#saveState").textContent(), /not saved/i);
  assert.equal(await page.locator("[data-act]").count(), 2);
  await page.getByRole("button", { name: "Retry" }).click();
  await status("Saved");
  await page.reload();
  assert.equal(await page.locator("[data-act]").count(), 2);
  assert.deepEqual(errors, []);
});

test("an older completion cannot report success while the latest write is pending", async t => {
  const { page, owner, state, status, errors, fault } = await actionPlan(t);
  await fault("hold");
  await owner.fill("First");
  await page.waitForFunction(() => !!window.releaseWrite);
  await page.evaluate(() => { window.releaseFirst = window.releaseWrite; delete window.releaseWrite; });
  await fault("hold");
  await owner.fill("Second");
  await page.waitForFunction(() => !!window.releaseWrite);
  await page.evaluate(() => window.releaseFirst());
  assert.match(await state.textContent(), /Saving/);
  await page.evaluate(() => window.releaseWrite());
  await status("Saved");
  await page.reload();
  assert.equal(await owner.inputValue(), "Second");
  assert.deepEqual(errors, []);
});

test("a multi-audit restore with a late collision rolls everything back", async t => {
  const { page, errors } = await offline(t);
  const initial = [audit("one", "A"), audit("other", "C"), audit("two", "D")];
  await restore(page, initial);
  await restore(page, [audit("one", "B"), audit("two", "C")], true);
  assert.deepEqual(await backup(page), initial);
  assert.deepEqual(errors, []);
});

test("multi-audit restore retains reused keys and removes obsolete keys only", async t => {
  const { page, errors } = await offline(t);
  await restore(page, [audit("one", "A", "B"), audit("other", "C"), audit("two", "D")]);
  await restore(page, [audit("one", "B"), audit("two", "E")]);
  assert.deepEqual(await backup(page), [audit("one", "B"), audit("other", "C"), audit("two", "E")]);
  assert.deepEqual(errors, []);
});
