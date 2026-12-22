#!/usr/bin/env node
// Uses sections, fonts and the InDesign download the way an editor does, on a computer or a phone.
//
//   node tools/designcraft/check-sections-interface.cjs --url http://localhost:3000/publications/issues/<id>/studio [--device desktop|phone] [--out <folder>] [--indesign]
const { chromium, devices } = require('playwright'), fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
const option = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const phone = option('device', 'desktop') === 'phone', out = path.resolve(option('out', 'sections-out')), errors = [], done = [];
const TALK = `Q: Will tuition rise next year?
A: The board votes in March. The proposal is two per cent for domestic students.

Q: What happens to the cafeteria contract?
A: It ends in June. Students will sit on the panel that chooses the next one, and the menu will be posted a week ahead.

Q: When does the residence open?
A: September. The first two floors are finished.`;
(async () => {
  fs.mkdirSync(out, { recursive: true });
  const browser = await chromium.launch(), context = await browser.newContext(phone ? { ...devices['iPhone 14'], defaultBrowserType: undefined, acceptDownloads: true } : { viewport: { width: 1440, height: 950 }, deviceScaleFactor: 2, acceptDownloads: true }), page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => m.type() === 'error' && !/favicon|404/.test(m.text()) && errors.push(m.text()));
  const shot = (name) => page.screenshot({ path: path.join(out, `${phone ? 'phone' : 'desktop'}-${name}.png`) }), step = (text) => { done.push(text); console.log('ok', text); };
  const chip = async (key) => { if (phone) await page.locator(`[data-chip="${key}"]`).click(); else { const g = page.locator(`details[data-group="${key}"]`); if (!(await g.evaluate((e) => e.open))) await g.locator('> summary').click(); } };
  const open = async (name) => { const g = page.locator(`details[data-group="${name}"]`); if (!(await g.evaluate((e) => e.open))) await g.locator('> summary').click(); };
  const pick = async (key) => { const v = page.locator(`[data-variant="${key}"]`); for (let n = 0; n < 5 && !(await v.count()); n++) { const more = page.locator(`details[data-group="${key.split(':')[0]}"] .live-more`); if (await more.count()) await more.first().click(); await page.waitForTimeout(500); } await v.locator('.live-page').waitFor(); await v.click(); };
  const close = async () => { if (phone) { const b = page.getByRole('button', { name: 'Close', exact: true }); if (await b.count()) await b.click(); } };
  const words = () => page.locator('.live-stage .live-page').evaluate((e) => [...e.querySelectorAll('text')].map((t) => t.textContent).join(' ').replace(/\s+/g, ' ')), faces = () => page.locator('.live-stage .live-page').evaluate((e) => [...new Set([...e.querySelectorAll('tspan')].map((t) => t.getAttribute('font-family')))].join(' '));

  await page.goto(option('url')); await page.locator('.live-main, .live-start').first().waitFor({ timeout: 40000 });
  if (await page.locator('.live-start').count()) { await page.getByRole('button', { name: 'Draft the issue' }).click(); await page.locator('.live-main').waitFor({ timeout: 90000 }); step('drafts the issue'); }

  // A story page: its headline, then every headline, in Salted.
  const headline = page.locator('.live-stage .live-hit[data-role="headline"]');
  for (let n = 1; n < 16; n++) { await page.locator('.live-thumb').nth(n).click(); if (await headline.count()) break; }
  await headline.first().click(); await chip('head-font'); await pick('head-font:salted'); await page.waitForTimeout(400);
  assert.match(await faces(), /Salted/, 'the headline is drawn in Salted'); await shot('salted'); step('sets a headline in Salted');

  // A section beside the story.
  await close(); if (phone) await page.locator('.live-page-options').click(); else await page.keyboard.press('Escape');
  await chip('add-section'); await pick('add-section:president');
  const section = page.locator('.live-stage .live-hit[data-frame^="section-"]:not([data-role="photo"])'); await section.first().waitFor(); step('adds a President answers section beside the story');
  if (phone) await page.locator('[data-chip="edit"]').click();
  await open('section-paste'); await page.locator('details[data-group="section-paste"] textarea').fill(TALK); await page.getByRole('button', { name: 'Replace the entries' }).click(); await page.waitForTimeout(500);
  assert.match(await words(), /cafeteria contract/, 'pasted questions are on the page'); assert.equal(await page.locator('.live-entries > li').count(), 3); step('reads pasted questions and answers');
  await page.getByRole('button', { name: /^Add a question/ }).click(); await page.locator('.live-entries > li[data-open] textarea').first().fill('One more question?'); await page.waitForTimeout(400);
  assert.match(await words(), /One more question/); step('adds an entry by hand'); await shot('section-words');
  await page.getByRole('button', { name: 'Remove entry 4' }).click();

  // Wider, another layout, another look.
  await chip('section-place'); await page.locator('[data-variant^="section-place:full-"]').first().waitFor({ timeout: 40000 }); await page.locator('[data-variant^="section-place:full-"]:not([disabled])').first().click(); await page.waitForTimeout(500); step('makes it as wide as the page');
  // The paper's own designs, with their artwork.
  for (const name of ['torn-paper', 'press-briefing', 'taped-notes']) {
    await chip('section-layout'); await pick('section-layout:' + name); await page.waitForTimeout(900);
    assert.match(await words(), /cafeteria contract/i); assert.ok(await page.locator('.live-stage .live-page image[href*="assets/sections/"]').count(), name + ' has its artwork');
    assert.deepEqual(await page.locator('.live-stage .live-page image').evaluateAll(async (all) => (await Promise.all(all.map((i) => new Promise((done) => { const t = new Image(); t.onload = () => done(null); t.onerror = () => done(i.getAttribute('href')); t.src = i.getAttribute('href'); })))).filter(Boolean)), [], 'artwork loads');
    await shot(name); step(`sets it as printed: ${name}`);
  }
  // A set space is filled by one question or by three.
  const depth = () => section.first().evaluate((e) => { const page = document.querySelector('.live-stage .live-page').getBoundingClientRect(); return e.getBoundingClientRect().height / page.height; });
  await chip('section-layout'); await pick('section-layout:torn-paper'); await chip('section-depth'); await pick('section-depth:0.5'); await page.waitForTimeout(900);
  const three = await depth(); await shot('half-three');
  if (phone) await page.locator('[data-chip="edit"]').click();
  for (const n of [3, 2]) await page.getByRole('button', { name: `Remove entry ${n}`, exact: true }).click();
  await page.waitForTimeout(900); const one = await depth(); await shot('half-one');
  assert.ok(Math.abs(three - one) < 0.03 && one > 0.3, `fills the same depth: ${three} and ${one}`); step('fills half the page with three questions, then with one');
  for (let n = 0; n < 2; n++) await page.getByRole('button', { name: 'Undo', exact: true }).click(); await page.waitForTimeout(500);
  await chip('section-layout'); await pick('section-layout:bubbles'); await page.waitForTimeout(400); await shot('bubbles'); step('changes to speech bubbles');
  await chip('section-look'); await pick('section-look:tint-round'); await chip('section-type'); await pick('section-type:hand'); await page.waitForTimeout(400); await shot('look'); step('changes the look and the type');

  // The layout as code: a mistake is explained and the page is kept; a new field appears.
  if (phone) await page.locator('[data-chip="edit"]').click();
  await open('section-code'); const code = page.getByLabel('Layout code', { exact: true });
  await code.fill('{ "stack": [ { "use": "head" }, { "each": { "liens": [ { "text": "{title}" } ] } } ] }');
  await page.locator('details[data-group="section-code"] .live-code-error', { hasText: 'Did you mean “lines”' }).waitFor(); assert.match(await words(), /cafeteria contract/); step('explains a mistake in the code and keeps the page');
  await code.fill('{ "stack": [ { "use": "head" }, { "each": { "row": [ { "text": "{n}", "as": "number" }, { "lines": [ { "text": "{title}", "as": "lead" }, { "text": "{topic}", "as": "meta" }, { "text": "{body}" } ] } ], "widths": ["26pt", 1] }, "columns": "auto", "min": 200, "rule": true }, { "use": "foot" } ] }');
  await page.waitForTimeout(500); assert.equal(await page.locator('details[data-group="section-code"] .live-code-error').count(), 0);
  await page.locator('.live-entry-name').first().click(); if (!(await page.getByLabel('Topic', { exact: true }).count())) await page.locator('.live-entry-name').first().click();
  await page.getByLabel('Topic', { exact: true }).fill('Money'); await page.waitForTimeout(400); assert.match(await words(), /Money/); await shot('code'); step('uses custom code with a new field');

  // Keep the design for later issues.
  await open('section-save'); await page.getByLabel('Name', { exact: true }).fill(`Numbered answers ${phone ? 'phone' : 'desktop'}`); await page.locator('details[data-group="section-save"] button').click();
  await page.locator('.live-notice', { hasText: 'is saved' }).waitFor({ state: 'attached' }); step('saves the design to the shared library');
  // A page of its own.
  await close(); const free = await page.locator('.live-thumb').evaluateAll((all) => all.findIndex((t) => /Open page/.test(t.getAttribute('aria-label')))), at = free < 0 ? (await page.locator('.live-thumb').count()) - 1 : free;
  await page.locator('.live-thumb').nth(at).click(); if (phone) await page.locator('.live-page-options').click();
  await chip('add-section'); await page.locator('.live-variant', { hasText: 'Numbered answers' }).first().click(); await section.first().waitFor(); step('starts a saved section on another page');
  if (phone) await page.locator('[data-chip="edit"]').click(); await open('section-paste'); await page.locator('details[data-group="section-paste"] textarea').fill(TALK); await page.getByRole('button', { name: 'Replace the entries' }).click(); await page.waitForTimeout(600); await shot('section-page');
  const printed = phone ? 'taped-notes' : 'torn-paper'; await chip('section-layout'); await pick('section-layout:' + printed); await chip('section-type'); await pick('section-type:printed'); await page.waitForTimeout(900); await shot('printed-page'); step(`gives a printed design the page: ${printed}`);
  await close();
  await page.getByRole('button', { name: /^(Save|Save changes|Save issue)$/ }).first().click(); await page.waitForTimeout(2500); await page.reload(); await page.locator('.live-main').waitFor({ timeout: 40000 });
  await page.locator('.live-thumb').nth(at).click(); assert.match(await words(), /cafeteria contract/i); step('is still there after saving and reloading');
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth) <= 0, 'nothing runs off the side');
  if (process.argv.includes('--indesign')) {
    // A section can push its story over. Fix it the way the checks suggest, or take the section off.
    for (let n = 0; n < 6; n++) {
      const checks = page.locator('.live-notes-button'); if (!/to fix/.test(await checks.getAttribute('aria-label'))) break;
      if ((await checks.getAttribute('aria-pressed')) !== 'true') await checks.click();
      await page.locator('.live-checks button').first().click();
      const fix = page.locator('details[data-group="fit"]');
      if (await fix.count()) { await fix.locator('.live-variant, p:has-text("None of these")').first().waitFor({ timeout: 40000 }); if (await fix.locator('.live-variant').count()) { await fix.locator('.live-variant').first().click(); await page.waitForTimeout(500); step('makes the story fit from the checks'); continue; } }
      await page.locator('.live-stage .live-hit[data-frame^="section-"]').first().click(); await chip('remove'); await page.locator('[data-variant="remove:section"]').click(); await page.waitForTimeout(500); step('takes the section off again');
    }
    if (phone) { await close(); await page.getByRole('button', { name: 'More tools' }).click(); }
    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 100000 }), page.getByRole('button', { name: 'Download for InDesign' }).click()]).catch(async (e) => { await shot('indesign-failed'); console.log(await page.locator('.live-notice').innerText().catch(() => ''), await page.locator('.live-checks').innerText().catch(() => '')); throw e; });
    await download.saveAs(path.join(out, 'indesign.zip')); step(`downloads ${download.suggestedFilename()}`);
  }
  if (errors.length) { console.log('PAGE ERRORS', errors); process.exitCode = 1; }
  console.log(`${done.length} steps passed`); await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
