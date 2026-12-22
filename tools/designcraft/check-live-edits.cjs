// Drafts an issue with the live page tools, makes random edits to every page the way the Issue
// Studio does, then builds the whole issue in DesignCraft. It reports pages where the live view
// said the text fits and the engine disagreed.
//
//   node tools/designcraft/check-live-edits.cjs --issue <folder with issue.json> [--seed 1] [--edits 4] [--library] [--only <part of a choice's key>] [--pdf out.pdf]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const option = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
const root = path.resolve(__dirname, '../../public/designcraft'), folder = path.resolve(option('issue', path.join(__dirname, '../../tests/fixtures/october')));
const types = { '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.wasm': 'application/wasm' };
const server = http.createServer((request, response) => {
  const url = decodeURIComponent(new URL(request.url, 'http://x').pathname);
  if (url === '/check.html') { response.setHeader('content-type', 'text/html'); return response.end('<!doctype html><meta charset="utf-8"><script src="/assets/markdown-it.min.js"></script><script src="/assets/jszip.min.js"></script>'); }
  const file = url.startsWith('/api/files/') ? path.join(folder, url.slice(11)) : path.join(root, url);
  if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) { response.statusCode = 404; return response.end(); }
  response.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream');
  fs.createReadStream(file).pipe(response);
});
(async () => {
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e));
  await page.goto(`http://127.0.0.1:${server.address().port}/check.html`);
  const report = await page.evaluate(async ({ seed, edits, library, pdf, only }) => {
    let state = seed * 7919 + 17;
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647, pick = (list) => list[Math.floor(random() * list.length)];
    const [{ loadLiveEngine }, I, V] = await Promise.all([import('/compiler/live-engine.js'), import('/compiler/live-issue.js'), import('/compiler/element-variants.js')]);
    const source = await (await fetch('/api/files/issue.json')).json(), engine = await loadLiveEngine({ base: '/', markdownit: window.markdownit }), sizes = new Map(), bytes = new Map();
    const sources = source.articles.map((a, i) => ({ id: 'a' + i, title: a.title, content: a.body, displayAuthor: a.author, attachments: (a.photos ?? []).map((p, k) => ({ id: `p${i}-${k}`, attachmentType: 'photo', filePath: p.path, originalFileName: p.path.split('/').pop(), caption: p.caption, photoNumber: k + 1 })) }));
    for (const s of sources) for (const a of s.attachments) { const blob = await (await fetch('/api/files/' + a.filePath)).blob(), image = await createImageBitmap(blob); sizes.set(a.id, { width: image.width, height: image.height }); bytes.set(a.id, await blob.arrayBuffer()); }
    const tools = { live: engine.live, library: engine.library, sizeOf: (p) => (p ? sizes.get(p.id) ?? null : null), photoFields: (caption, credit) => (credit ? { caption: `${caption} · Credit: ${credit}`, captionText: caption, credit } : { caption }) };
    const studio = { houseStyle: 'ote-2025', pageBudget: 16, pages: [], reservations: [{ id: 'ad1', pageNumber: 6, rect: [384, 420, 336, 324], kind: 'booked-ad' }], plannerState: null, placements: sources.map((s, i) => ({ id: 'pl' + i, articleId: s.id, pageIds: [], imageChoices: s.attachments.map((a) => ({ attachmentId: a.id, caption: a.caption })) })) };
    const info = { title: source.issue.title ?? '', volume: source.issue.volume, number: source.issue.number, date: source.issue.date, year: source.issue.year };
    let model = I.draftIssue(I.openIssue({ state: studio, sources, info, tools }), tools).model;
    const made = {};
    for (const { page: { id }, pageNumber } of I.layoutIssue(model, tools)) for (let n = 0; n < edits; n++) {
      const set = I.layoutIssue(model, tools).find((p) => p.page.id === id), frame = library && n === 0 ? null : pick([null, ...set.frames.filter((f) => ['headline', 'byline', 'body', 'photo', 'caption', 'quote'].includes(f.role) || f.section || (f.role === 'text' && /^(quote|cover)-/.test(f.id)))]);
      const groups = V.variantGroups(model, tools, id, frame), wanted = library && n === 0 ? groups.filter((g) => g.key.startsWith('library')) : groups;
      for (let attempt = 0; attempt < 14; attempt++) {
        const named = only && n === 0 ? groups.flatMap((g) => g.items).find((i) => i.key.includes(only)) : null, group = pick(wanted.length ? wanted : groups), item = named ?? (group && pick(group.items));
        if (!item || item.current) continue;
        const outcome = V.tryVariant(model, tools, item, id, { sources, frameId: frame?.id ?? null });
        if (outcome.ok && outcome.model) { model = outcome.model; (made[pageNumber] ??= []).push(item.key); break; }
      }
    }
    const set = I.layoutIssue(model, tools), recipe = I.toRecipe(model), plan = recipe.issueBundle.layoutPlan;
    const issue = { schemaVersion: 'ote.designcraft.issue.v1', issue: { id: 'check', ...info }, articles: [...model.articles.values()].map(({ spare, ...a }) => a), layoutPlan: { ...plan, cover: { ...plan.cover, ...info }, pages: model.pages.map((p) => ({ id: p.id, pageNumber: p.pageNumber, templateId: 'saved-' + p.id, kind: p.template.kind, articleIds: p.articleIds, mode: 'replace' })) } };
    const zip = new JSZip();
    zip.file('issue.json', JSON.stringify(issue)); zip.file('templates.json', JSON.stringify({ ...engine.library, templates: model.pages.map((p) => ({ ...p.template, id: 'saved-' + p.id })) }));
    for (const a of model.articles.values()) for (const p of a.photos) zip.file(p.path, bytes.get(p.id));
    const worker = new Worker('/compiler/worker.js');
    const built = await zip.generateAsync({ type: 'uint8array' }).then((data) => new Promise((resolve) => { worker.onmessage = ({ data: reply }) => reply.progress || resolve(reply.error ? { status: 'error', message: reply.error } : reply.result); worker.postMessage({ id: 1, type: 'compile', mode: 'issue', recipe: data }); }));
    const base64 = (data) => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(new Blob([data])); });
    return { status: built.status, message: built.message ?? '', issues: (built.preflight?.issues ?? []).filter((i) => i.severity === 'error').map((i) => i.message), made, live: set.flatMap((p) => p.warnings.filter((w) => w.level === 'error').map((w) => `${p.pageNumber}: ${w.text}`)), pages: set.map((p) => `${p.pageNumber} ${p.page.template.name} [${p.page.templateId}] free ${Object.values(p.story).map((s) => s.freeLines).join('/')}`), pdf: pdf && built.pdf ? await base64(built.pdf) : null };
  }, { seed: Number(option('seed', 1)), edits: Number(option('edits', 4)), library: process.argv.includes('--library'), pdf: !!option('pdf'), only: option('only', '') });
  if (report.pdf) fs.writeFileSync(option('pdf'), Buffer.from(report.pdf, 'base64'));
  delete report.pdf;
  console.log(report.status, report.message.slice(0, 1500), report.issues);
  if (report.status !== 'completed' || process.argv.includes('--verbose')) console.log(JSON.stringify({ made: report.made, live: report.live, pages: report.pages }, null, 1));
  await browser.close(); server.close();
  process.exitCode = report.status === 'completed' ? 0 : 1;
})().catch((e) => { console.error(e); process.exit(1); });
