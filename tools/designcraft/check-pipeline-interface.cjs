/**
 * From the plan to the page with more stories than the issue can hold, in a real browser: find room
 * for one, add pages, hold one back, change the plan and see the pages follow, word the cover.
 *
 *   node tools/designcraft/check-pipeline-interface.cjs --url <studio address> --out <folder> [--phone] [--pdf]
 *
 * The issue needs more stories than fit, and at least one that is not approved. Use a scratch copy.
 */
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const option = (name) => { const i = process.argv.indexOf('--' + name); return i < 0 ? '' : process.argv[i + 1]; };
const out = option('out') || '.', phone = process.argv.includes('--phone');
fs.mkdirSync(out, { recursive: true });

(async () => {
  const browser = await chromium.launch(), context = await browser.newContext(phone ? devices['iPhone 14'] : { viewport: { width: 1440, height: 950 }, deviceScaleFactor: 2 }), page = await context.newPage(), failures = [];
  page.setDefaultTimeout(20000); page.on('pageerror', (e) => failures.push(e.message));
  let steps = 0;
  const step = (text) => { steps++; console.log('ok', text); }, shot = (name) => page.screenshot({ path: path.join(out, `${phone ? 'phone' : 'desktop'}-${name}.png`) });
  const tray = page.locator('.live-tray > div'), thumbs = page.locator('.live-thumb'), notice = page.locator('.live-notice'), tab = (name) => page.getByRole('tab', { name, exact: true }).click();
  const titles = () => tray.locator('strong').allTextContents(), shut = async () => { const b = page.locator('.live-sheet-close'); if (await b.count() && await b.isVisible()) await b.click(); };
  const checks = async () => { const b = page.locator('.live-notes-button'); if (await b.getAttribute('aria-pressed') !== 'true') await b.click(); const text = await page.locator('.live-inspector').innerText(); await shot('checks'); await shut(); if (!phone) await b.click(); return text; };
  const room = async (title) => { await shut(); await tray.filter({ hasText: title }).getByRole('button', { name: 'Find room' }).click(); await page.locator('details[data-group="room"]').waitFor(); await page.waitForFunction(() => !document.querySelector('details[data-group="room"] [role="status"]'), null, { timeout: 60000 }); };

  try {
    await page.goto(option('url')); await page.locator('.live-main, .live-start').first().waitFor({ timeout: 40000 });
    if (await page.locator('.live-start').count()) { await page.getByRole('button', { name: 'Draft the issue' }).click(); await page.locator('.live-main').waitFor({ timeout: 90000 }); }
    const before = await titles(), count = await thumbs.count(); assert.ok(before.length > 2, 'the issue has more stories than fit'); step(`drafts ${count} pages and names ${before.length} stories that did not fit`);

    // Straight from the cover: every offer has been tried, and says what it takes.
    const began = Date.now(); await room(before[0]);
    const offers = page.locator('details[data-group="room"] .live-variant'), labels = await offers.evaluateAll((all) => all.map((b) => `${b.querySelector('strong').textContent} · ${b.querySelector('small').textContent}`));
    console.log(`   ${labels.length} offers in ${((Date.now() - began) / 1000).toFixed(1)} s\n   ${labels.join('\n   ')}`); await shot('find-room');
    assert.ok(labels.length, 'at least one page can take the story'); await offers.first().click(); await page.waitForTimeout(500);
    assert.ok(!(await titles()).includes(before[0]), 'the story has a page'); assert.ok(Number(/\d+/.exec(await page.locator('.live-stage-heading h2').textContent())[0]) > 1, 'its page is shown'); await shut(); await shot('placed'); step('puts a story on a page that can take it');

    const second = (await titles())[0]; await room(second); await page.getByRole('button', { name: 'Add 4 pages' }).click(); await page.waitForTimeout(500);
    assert.equal(await thumbs.count(), count + 4); step('adds four pages');
    await room(second); await offers.first().click(); await page.waitForTimeout(500); assert.ok(!(await titles()).includes(second)); step('puts a story on one of them');

    const third = (await titles())[0];
    if (third) { await room(third); await page.getByRole('button', { name: 'Hold for another issue' }).click(); await page.waitForTimeout(400); assert.ok(!(await titles()).includes(third)); assert.match(await notice.textContent(), /held back/); const box = await notice.boundingBox(); assert.ok(box.y >= 0 && box.y < page.viewportSize().height, 'the message can be seen'); step('holds a story for another issue, and says so'); }

    const list = await checks(); assert.match(list, /not approved yet/i); if ((await titles()).length) assert.match(list, /stories with no page/i); step('lists stories with no page and stories not approved');

    // The front: a line is worded for the cover, and its page number stays.
    await thumbs.first().click(); const line = page.locator('.live-stage .live-hit[aria-label^="Cover"], .live-stage .live-hit[data-role="text"]'); let field = null;
    for (let i = 0; i < await line.count() && !field; i++) { await line.nth(i).click(); if (phone) { const edit = page.locator('[data-chip="edit"]'); if (await edit.count()) await edit.click(); } const f = page.getByLabel('Wording on the cover'); if (await f.count()) field = f; else await shut(); }
    assert.ok(field, 'a cover title can be worded'); await field.fill('Short cover words'); await page.waitForTimeout(500);
    const front = () => page.locator('.live-stage .live-page').evaluate((e) => [...e.querySelectorAll('text')].map((t) => t.textContent).join(' ').replace(/\s+/g, ' ')); assert.match(await front(), /short cover words/i); await shot('cover-words'); await shut(); step('words a story for the cover');

    // Changes in the plan reach the pages.
    const featured = await thumbs.nth(1).getAttribute('aria-label'), lead = featured.replace(/^Page \d+: /, '').replace(/, \d+ to fix$/, '');
    await tab('Plan'); await shot('plan'); const plan = await page.locator('#studio-panel-plan').innerText(); assert.match(plan, /stories approved/i); assert.match(plan, /words, about \d+ page/i); step('shows approval and length in the plan');
    const story = page.locator('.studio-article').filter({ hasText: lead.split(', ')[0] }).first(); await story.click(); await page.getByLabel('Include in this layout').uncheck(); await tab('Pages'); await page.locator('.live-main').waitFor(); await page.waitForTimeout(900);
    assert.match(await notice.textContent(), /laid out again/); assert.doesNotMatch(await checks(), /no story|has left the issue|on no page inside/i); step('opens the page of a story taken out in the plan');

    // A story whose page prints exactly one photo of its own: without it, the text takes the space.
    let story1 = null, sheet = -1;
    for (let i = 1; i < await thumbs.count() && !story1; i++) {
      await thumbs.nth(i).click(); const photos = page.locator('.live-stage .live-hit[data-role="photo"]'), heads = page.locator('.live-stage .live-hit[data-role="headline"]');
      if (await photos.count() === 1 && await heads.count() === 1) { story1 = (await thumbs.nth(i).getAttribute('aria-label')).replace(/^Page \d+: /, '').replace(/, \d+ to fix$/, ''); sheet = i; }
    }
    assert.ok(story1, 'a page prints one photo'); await tab('Plan');
    if (phone && await page.locator('.studio-plan-back').isVisible()) await page.locator('.studio-plan-back').click();
    await page.locator('.studio-article').filter({ hasText: story1 }).first().click();
    const ticked = page.locator('.studio-image input[type="checkbox"]:checked'); while (await ticked.count()) await ticked.first().uncheck();
    await tab('Pages'); await page.locator('.live-main').waitFor(); await page.waitForTimeout(900); await thumbs.nth(sheet).click();
    assert.equal(await page.locator('.live-stage .live-hit[data-role="photo"]').count(), 0, 'no empty photo frame is left'); await shot('photo-off'); step('closes the gap of a photo unticked in the plan');

    if (phone) await page.getByRole('button', { name: 'Save changes' }).click(); else await page.getByRole('button', { name: 'Save issue' }).click();
    await page.getByText('Saved.').first().waitFor({ state: 'attached' }); const kept = await titles(), reasons = await tray.locator('small').allTextContents(); await page.reload(); await page.locator('.live-main').waitFor({ timeout: 40000 });
    assert.deepEqual(await titles(), kept); assert.deepEqual(await tray.locator('small').allTextContents(), reasons); await thumbs.first().click(); assert.match(await front(), /short cover words/i); step('is the same after saving and reloading');

    if (process.argv.includes('--pdf')) {
      await page.getByRole('button', { name: 'Make the PDF', exact: true }).click(); const link = page.locator('.live-toolbar a[href*="proof.pdf"]');
      await Promise.race([link.waitFor({ timeout: 90000 }), page.waitForFunction(() => /failed|would stop/.test(document.querySelector('.live-notice')?.textContent ?? ''), null, { timeout: 90000 })]);
      assert.ok(await link.count(), await notice.textContent()); const pdf = await context.request.get(new URL(await link.getAttribute('href'), page.url()).href); fs.writeFileSync(path.join(out, 'issue.pdf'), await pdf.body()); step('makes the PDF of the changed issue');
    }

    await tab('Proofs'); const release = await page.locator('.studio-release').evaluate((d) => { d.open = true; return d.innerText; }); assert.match(release, /is not approved yet/); assert.doesNotMatch(release, /[0-9a-f]{8}-[0-9a-f]{4}/, 'blockers use titles'); await shot('release'); step('names what stops the release');
    assert.deepEqual(failures, []); console.log(`${steps} steps passed`);
  } catch (error) { await shot('failed'); console.error(error, failures); process.exitCode = 1; }
  await browser.close();
})();
