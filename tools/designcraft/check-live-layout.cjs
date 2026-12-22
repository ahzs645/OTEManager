#!/usr/bin/env node
// Compare the live (Pretext) page setting with the DesignCraft engine, in Chromium.
//
//   node tools/designcraft/check-live-layout.cjs --issue <folder with issue.json and media/> [--limit n] [--shots <folder>]
//
// Composes every article in every pattern its photos allow, then builds the same template in the
// headless engine and records whether the engine agrees that the copy fits.
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../../public/designcraft');
const option = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const folder = option('issue'), limit = Number(option('limit', 24)), shots = option('shots', ''), design = option('design', 'ote-2025');
if (!folder) { console.error('Pass --issue <folder>.'); process.exit(2); }
const types = { '.js': 'text/javascript', '.json': 'application/json', '.html': 'text/html', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/live.html') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><meta charset=utf-8><script src="/assets/markdown-it.min.js"></script><script src="/assets/jszip.min.js"></script>'); }
  const base = url.startsWith('/issue/') ? path.resolve(folder) : root, file = path.join(base, url.replace(/^\/issue/, ''));
  if (!file.startsWith(base) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(0, r));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message)); page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
  await page.goto(origin + '/live.html');
  const report = await page.evaluate(async ({ limit, design, shots }) => {
    const [{ loadLiveEngine }, { composePage }, { patternsFor, defaultSpec }] = await Promise.all([import('/compiler/live-engine.js'), import('/compiler/layout-composer.js'), import('/compiler/layout-patterns.js')]);
    const source = await (await fetch('/issue/issue.json')).json();
    const engine = await loadLiveEngine({ base: '/', markdownit: window.markdownit });
    const articles = source.articles.map((a, ai) => ({ id: 'a' + ai, title: a.title, author: a.author, body: a.body, photos: (a.photos ?? []).map((p, i) => ({ id: `p${ai}-${i}`, path: 'media/' + (p.file ?? p.path).replace(/^media\//, ''), caption: [p.caption, p.credit && 'Credit: ' + p.credit].filter(Boolean).join(' · '), captionText: p.caption, credit: p.credit })) }));
    const sizes = new Map();
    for (const a of articles) for (const p of a.photos) { const image = await createImageBitmap(await (await fetch('/issue/' + p.path)).blob()); sizes.set(p.path, { width: image.width, height: image.height }); }
    const sizeOf = (p) => (p ? sizes.get(p.path) ?? null : null);
    const pages = [], began = performance.now();
    let evaluations = 0;
    for (const article of articles) for (const pattern of patternsFor(article, sizeOf)) for (const body of [null, { size: 9.7, leading: 11.6, indent: 4.5, gap: 0 }]) {
      const composed = composePage({ live: engine.live, library: engine.library, design: design || null, pageNumber: 4, sizeOf, stories: [{ article, spec: { ...defaultSpec({ body }), blocks: pattern.blocks } }], pattern: pattern.key, name: pattern.name });
      evaluations += composed.evaluations; pages.push({ article, pattern: pattern.key, composed, body: body ? 'print' : 'house' });
    }
    const elapsed = performance.now() - began, fitting = pages.filter((p) => p.composed.fits && p.composed.stories[0].freeLines <= 4);
    const worker = new Worker('/compiler/worker.js');
    let next = 0; const waiting = new Map();
    worker.onmessage = ({ data }) => { if (data.progress) return; const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w[1](Error(data.error)) : w[0](data.result); };
    const call = (message) => new Promise((resolve, reject) => { const id = ++next; waiting.set(id, [resolve, reject]); worker.postMessage({ ...message, id }); });
    const toBase64 = (bytes) => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(new Blob([bytes])); });
    const results = [], step = Math.max(1, Math.floor(fitting.length / limit));
    for (const item of fitting.filter((_, i) => i % step === 0).slice(0, limit)) {
      const zip = new JSZip(), { template } = item.composed, issue = { schemaVersion: 'ote.designcraft.issue.v1', issue: { id: 'x', volume: 32, number: 2, date: '2025-10-16', year: 2025, title: '' }, articles: [item.article], layoutPlan: { pages: [] } };
      zip.file('issue.json', JSON.stringify(issue)); zip.file('templates.json', JSON.stringify({ ...engine.library, templates: [template] })); zip.file('page-plan.json', JSON.stringify({ templateId: template.id, articleIds: [item.article.id], controls: { 'page-number': '4' } }));
      for (const p of item.article.photos) zip.file(p.path, await (await fetch('/issue/' + p.path)).arrayBuffer());
      const built = await call({ type: 'compile', mode: 'page', recipe: await zip.generateAsync({ type: 'uint8array' }) });
      const s = item.composed.stories[0];
      results.push({ article: item.article.title.slice(0, 32), pattern: item.pattern, body: item.body, lines: s.lines, free: s.freeLines, scale: Math.round(s.scale * 100) / 100, engine: built.status, message: built.status === 'completed' ? '' : (built.message + ' ' + (built.preflight?.issues ?? []).filter((i) => i.severity === 'error').map((i) => i.message).join('; ')).slice(0, 220), pdf: shots && built.pdf ? await toBase64(built.pdf) : null });
    }
    return { composed: pages.length, fits: pages.filter((p) => p.composed.fits).length, elapsed: Math.round(elapsed), evaluations, results, missed: pages.filter((p) => !p.composed.fits).map((p) => [p.article.title.slice(0, 26), p.pattern, p.body, p.composed.stories[0]?.overset, p.composed.problems.join()].join(' | ')) };
  }, { limit, design, shots });
  for (const r of report.results) { if (r.pdf) { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, `${report.results.indexOf(r)}-${r.pattern}.pdf`), Buffer.from(r.pdf, 'base64')); } delete r.pdf; }
  console.log(`${report.fits}/${report.composed} compositions fit in the live setting (${report.evaluations} page settings in ${report.elapsed} ms)`);
  if (process.argv.includes('--verbose')) console.log(report.missed.join('\n'));
  console.table(report.results);
  const agreed = report.results.filter((r) => r.engine === 'completed').length;
  console.log(`DesignCraft agreed on ${agreed} of ${report.results.length}`);
  await browser.close(); server.close();
})().catch((e) => { console.error(e); process.exit(1); });
