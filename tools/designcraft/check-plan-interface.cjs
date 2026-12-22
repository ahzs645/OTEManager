/**
 * Adding stories to an issue from the plan and from the pages, in a real browser: search, add, move a
 * story out of another issue, take the move back, put one straight on a page, take one out.
 *
 *   node tools/designcraft/check-plan-interface.cjs --url <studio address> --backend <test backend> --out <folder> [--phone]
 *
 * It adds its own stories through local-test-backend.mjs first, so it runs only on this computer.
 */
const { chromium, devices } = require('playwright'), assert = require('node:assert/strict'), fs = require('node:fs'), path = require('node:path');
const option = (name) => { const i = process.argv.indexOf('--' + name); return i < 0 ? '' : process.argv[i + 1]; };
const out = option('out') || '.', phone = process.argv.includes('--phone'), url = option('url'), backend = option('backend');
for (const u of [url, backend]) assert.ok(['localhost', '127.0.0.1'].includes(new URL(u).hostname), 'use a local app and test backend');
fs.mkdirSync(out, { recursive: true });
const call = async (kind, name, data) => {
  const reply = await (await fetch(`${backend}/api/${kind === 'query' ? 'query' : 'mutation'}`, { method: 'POST', body: JSON.stringify({ path: kind === 'query' ? 'app:read' : 'app:write', args: [{ secret: process.env.CONVEX_SERVER_SECRET || 'local-test', operation: name, data }], format: 'json' }) })).json();
  if (reply.status !== 'success') throw Error(reply.errorMessage);
  return reply.value;
};
const write = (name, data) => call('mutation', name, data), read = (name, data) => call('query', name, data);
const story = async (title, status, issueId) => {
  const { articleId } = await write('createArticle', { title, authorGivenName: 'Test', authorSurname: 'Writer', authorEmail: 'writer@example.test', ...(issueId ? { issueId } : {}) });
  await write('updateArticleContent', { articleId, content: Array(6).fill('A paragraph of plain test words for this story. '.repeat(6)).join('\n\n') });
  if (status) await write('updateArticleStatus', { articleId, status });
  return articleId;
};

(async () => {
  const { volume } = await write('createVolume', { volumeNumber: 77, year: 2031 }), { issue: other } = await write('createIssue', { volumeId: volume.id, issueNumber: 9 });
  const ids = { plain: await story('Zebra crossing approved', 'Approved'), placed: await story('Zebra parade approved', 'Approved'), draft: await story('Zebra draft waiting'), elsewhere: await story('Zebra in another issue', 'Approved', other.id) };
  const issueOf = async (id) => (await read('getArticleById', { id })).article.issueId, here = new URL(url).pathname.split('/')[3];

  const browser = await chromium.launch(), context = await browser.newContext(phone ? devices['iPhone 14'] : { viewport: { width: 1440, height: 950 }, deviceScaleFactor: 2 }), page = await context.newPage(), failures = [];
  page.setDefaultTimeout(20000); page.on('pageerror', (e) => failures.push(e.message)); page.on('console', (m) => { if (m.type() === 'error' && /Warning|hydrat|key/i.test(m.text())) failures.push(m.text().slice(0, 300)); });
  let steps = 0;
  const step = (text) => { steps++; console.log('ok', text); }, shot = (name) => page.screenshot({ path: path.join(out, `${phone ? 'phone' : 'desktop'}-${name}.png`) });
  const tab = (name) => page.getByRole('tab', { name, exact: true }).click(), said = (text) => page.locator('.live-notice').filter({ hasText: text }).waitFor();
  const picker = page.locator('.picker'), search = page.getByLabel('Find stories to add'), row = (title) => picker.locator('li').filter({ hasText: title }), listed = (title) => page.locator('.studio-article').filter({ hasText: title });
  const back = async () => { const b = page.locator('.studio-plan-back'); if (await b.isVisible()) await b.click(); }, sideways = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const openPicker = async () => { if (!await picker.isVisible()) await page.locator('.plan-stories').getByRole('button', { name: 'Add stories' }).click(); await picker.waitFor(); };

  try {
    await page.goto(url); await page.locator('.live-main, .live-start').first().waitFor({ timeout: 40000 });
    if (await page.locator('.live-start').count()) { await row('Zebra crossing').waitFor(); await shot('start'); await page.getByRole('button', { name: 'Draft the issue' }).click(); await page.locator('.live-main').waitFor({ timeout: 90000 }); }

    await tab('Plan'); await page.locator('.plan-sheet .live-page').first().waitFor({ state: 'attached', timeout: 40000 }); await page.waitForTimeout(300); await shot('plan'); assert.ok(await sideways() <= 0, 'the plan does not scroll sideways');
    const text = await page.locator('#studio-panel-plan').innerText(); assert.match(text, /pages filled/); assert.match(text, /stories approved/); assert.match(text, /words, about \d+ page/); step('shows the plan with its pages drawn');

    await openPicker(); await row('Zebra crossing').waitFor(); assert.ok(await row('Zebra draft').count(), 'stories that are not approved are offered too'); assert.equal(await row('Zebra in another').count(), 0); await shot('add'); step('offers stories that belong to no issue');
    await search.fill('zebra'); await row('Zebra in another').waitFor(); assert.match(await row('Zebra in another').innerText(), /In Volume 77 Issue 9/); await shot('search'); step('finds every story by title, and says which issue has it');
    await search.fill('writer crossing'); await row('Zebra draft').waitFor({ state: 'detached' }); await row('Zebra crossing').getByRole('button').click(); await said('is in this issue now');
    assert.equal(await issueOf(ids.plain), here); await back(); await listed('Zebra crossing').waitFor(); await shot('added'); step('adds a story, and it is in this issue on the server');

    await openPicker(); await search.fill('zebra another'); await row('Zebra in another').getByRole('button', { name: /^Move/ }).click(); assert.match(await row('Zebra in another').innerText(), /takes it out of Volume 77 Issue 9/); await shot('move'); assert.equal(await issueOf(ids.elsewhere), other.id, 'nothing moves before the check is answered');
    await row('Zebra in another').getByRole('button', { name: 'Move it' }).click(); await said('and out of'); assert.equal(await issueOf(ids.elsewhere), here); step('moves a story from another issue, after asking');
    await page.locator('.live-notice').getByRole('button', { name: 'Undo' }).click(); await said('is back where it was'); assert.equal(await issueOf(ids.elsewhere), other.id); step('takes the move back');

    await back(); await listed('Zebra crossing').click(); await shot('story'); await page.getByRole('button', { name: 'Take out of this issue' }).click(); await page.getByRole('button', { name: 'Take it out' }).click(); await said('is out of this issue'); assert.equal(await issueOf(ids.plain), null); assert.equal(await listed('Zebra crossing').count(), 0); step('takes a story out');
    await page.locator('.live-notice').getByRole('button', { name: 'Undo' }).click(); await said('is back where it was'); assert.equal(await issueOf(ids.plain), here); step('and puts it back');

    if (phone) { await back(); await page.locator('.studio-plan-views').getByRole('button', { name: 'Issue map' }).click(); }
    await page.locator('.plan-page').nth(3).click(); await page.getByRole('button', { name: 'Reserve', exact: true }).click(); await page.locator('.studio-reservation').waitFor(); await page.locator('.studio-reservation summary').click(); assert.equal(await page.getByLabel('Reservation Width').inputValue(), '336'); await shot('page'); step('reserves space on a page');
    await page.getByLabel('Keep position').uncheck(); await page.getByRole('button', { name: 'Remove reservation' }).click(); assert.equal(await page.locator('.studio-reservation').count(), 0);

    // Holding the story of pages 2 and 3 opens them; the map goes straight to filling one.
    const shut = async () => { const b = page.locator('.live-sheet-close'); if (await b.count() && await b.isVisible()) await b.click(); }, showMap = async () => { if (phone) { await back(); await page.locator('.studio-plan-views').getByRole('button', { name: 'Issue map' }).click(); } };
    await showMap(); await page.locator('.plan-page').nth(1).click(); await page.locator('.plan-on button').first().click(); await page.getByLabel('Print in this issue').uncheck(); await showMap(); await page.locator('.plan-page').nth(1).click(); await page.getByRole('button', { name: /^(Open|Fill) this page$/ }).click();
    await page.locator('.live-main').waitFor(); await said('laid out again'); assert.match(await page.locator('.live-stage-heading h2').textContent(), /Page 2/); step('holds a story back and opens its page from the map');

    // The story goes on the page in view, and undo takes it off again without losing it.
    const adder = page.locator('.live-toolbar').getByRole('button', { name: 'Add stories' });
    await adder.click(); assert.equal(await page.getByRole('button', { name: 'Onto page 2' }).getAttribute('aria-pressed'), 'true', 'an empty page is what the story is for'); await search.fill('zebra parade'); await shot('pages-add'); await row('Zebra parade').getByRole('button').click();
    await said('in this issue now, on page 2'); assert.equal(await issueOf(ids.placed), here); assert.match(await page.locator('.live-thumb.selected').getAttribute('aria-label'), /Zebra parade/); await shot('pages-added'); step('adds a story straight onto the page in view');
    await shut(); await page.getByRole('button', { name: 'Undo', exact: true }).first().click(); await page.locator('.live-tray li').filter({ hasText: 'Zebra parade' }).waitFor(); await page.locator('.live-tray').scrollIntoViewIfNeeded(); await shot('tray'); step('undo takes it off the page and keeps it in the issue');
    await page.locator('.live-thumb').nth(3).click(); await adder.click(); await page.getByRole('button', { name: 'Onto page 4' }).click(); await search.fill('zebra draft'); await row('Zebra draft').getByRole('button').click(); await said('does not fit on page 4'); await page.locator('details[data-group="room"] .live-variant').first().waitFor(); await shot('no-fit'); step('offers other places when the page is full'); await page.locator('details[data-group="room"] .live-variant').first().click(); await page.locator('.live-tray li').filter({ hasText: 'Zebra draft' }).waitFor({ state: 'detached' }); await shut();

    // Taking out a story that is on a page opens the page again and leaves nothing behind.
    await tab('Plan'); await back(); if (phone) await page.locator('.studio-plan-views').getByRole('button', { name: 'Stories' }).click(); await listed('Zebra draft').click(); assert.match(await listed('Zebra draft').first().textContent(), /Page \d/); await page.getByRole('button', { name: 'Take out of this issue' }).click(); await page.getByRole('button', { name: 'Take it out' }).click(); await said('is out of this issue'); assert.equal(await issueOf(ids.draft), null);
    assert.equal(await page.getByText('left this issue').count(), 0, 'no page still points at it'); await tab('Pages'); await page.locator('.live-main').waitFor(); await said('laid out again'); assert.equal(await page.locator('.live-thumb[aria-label*="Zebra draft"]').count(), 0); step('takes a placed story out, and its page follows');

    const triangles = async () => page.evaluate(() => [...document.querySelectorAll('summary')].filter((s) => getComputedStyle(s).display === 'list-item').length);
    assert.equal(await triangles(), 0); await tab('Proofs'); assert.equal(await triangles(), 0); await shot('proofs'); assert.ok(await sideways() <= 0); step('has no browser triangles');
    await tab('Pages'); await page.locator('.live-main').waitFor(); await page.getByRole('button', { name: phone ? 'Save changes' : 'Save issue' }).click(); await said('Saved.'); await page.reload(); await page.locator('.live-main').waitFor({ timeout: 40000 }); assert.ok(await page.locator('.live-tray li').filter({ hasText: 'Zebra parade' }).count()); step('is the same after saving and reloading');
    assert.deepEqual(failures, []); console.log(`${steps} steps passed`);
  } catch (error) { await shot('failed'); console.error(error, failures); process.exitCode = 1; }
  await browser.close();
})();
