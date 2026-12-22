#!/usr/bin/env node
// Set every kind of section in every layout, look and type at several widths with Pretext, build the
// same pages in the DesignCraft engine, and report any text the engine could not fit.
//
//   node tools/designcraft/check-sections.cjs [--design ote-2025|ote-2024|classic] [--kind president] [--layout bubbles] [--part 1/3] [--shots <folder>]
const http = require('node:http'), fs = require('node:fs'), path = require('node:path');
const { chromium } = require('playwright');
const root = path.resolve(__dirname, '../../public/designcraft');
const option = (name, fallback) => { const i = process.argv.indexOf('--' + name); return i < 0 ? fallback : process.argv[i + 1]; };
const types = { '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const url = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (url === '/check.html') { res.setHeader('content-type', 'text/html'); return res.end('<!doctype html><meta charset=utf-8><script src="/assets/markdown-it.min.js"></script><script src="/assets/jszip.min.js"></script>'); }
  const file = path.join(root, url);
  if (!file.startsWith(root) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.statusCode = 404; return res.end(); }
  res.setHeader('content-type', types[path.extname(file)] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(res);
});
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch(), page = await browser.newPage();
  page.on('pageerror', (e) => console.error(e.message)); page.on('console', (m) => m.type() === 'error' && console.error(m.text()));
  await page.goto(`http://127.0.0.1:${server.address().port}/check.html`);
  const [part, parts] = option('part', '1/1').split('/').map(Number), shots = option('shots', '');
  const report = await page.evaluate(async ({ design, kind, layout, part, parts, shots }) => {
    const [{ loadLiveEngine }, { composeSections }, S, K] = await Promise.all(['live-engine', 'layout-composer', 'sections', 'section-kinds'].map((n) => import(`/compiler/${n}.js`)));
    const { live, library } = await loadLiveEngine({ base: '/', markdownit: window.markdownit });
    const words = 'We heard from students in every faculty that the price of food on campus is the first thing they would change. The kitchen now buys from three farms in the region, and the menu posts its prices a week ahead. Nobody expects that to solve everything, but “it is a start,” as one person said. '.split(' ');
    const say = (n, from = 0) => Array.from({ length: n }, (_, i) => words[(i + from) % words.length]).join(' ').replace(/[,.]?$/, '.');
    const long = { president: 5, interview: 5, events: 7, people: 6, facts: 5, numbers: 6, timeline: 5, voices: 5, letters: 3, list: 5, steps: 5, poll: 5, contributors: 6, callout: 2, custom: 4 };
    const value = (k, i) => ({ events: ['Mon 12', 'Wed 14', 'Thu 15', 'Sat 17'][i % 4], timeline: ['Sept 2, 2024', 'October', 'Jan 14', 'Now'][i % 4], poll: ['61%', '22%', '9.5%', '100%'][i % 4], numbers: ['4,812', '$2.7M', '38%', '1 in 5'][i % 4] })[k] ?? String(i + 1);
    const content = (k) => ({ heading: { president: 'President answers', people: 'Meet the board', numbers: 'The budget by the numbers' }[k] ?? 'What happens on campus', kicker: 'Student life', intro: say(16), closing: 'Send yours to the newspaper before the end of the month.', items: Array.from({ length: long[k] }, (_, i) => Object.fromEntries(K.kindOf(k).item.filter((f) => !f.photo).map((f) => [f.key, f.key === 'value' ? value(k, i) : f.key === 'body' ? (k === 'people' ? say(22, i * 7) : i === 1 ? `${say(28, i)}\n\n**In short:** ${say(12, 9)}` : say(20 + (i % 3) * 14, i * 5)) : f.key === 'meta' ? 'Room 7-150, 4 p.m.' : k === 'president' || k === 'interview' ? `Will you ${say(9, i * 3).replace(/\.$/, '')}?` : say(3 + (i % 3), i * 4).replace(/[.,”“]/g, '')]))) });
    const looks = K.SECTION_LOOKS, faces = K.SECTION_TYPES, cases = [];
    let turn = 0;
    for (const k of K.SECTION_KINDS) for (const l of k.layouts) if ((!kind || k.key === kind) && (!layout || l === layout)) for (const arrangement of ['one-two', 'stack']) {
      const own = () => { const n = turn++; return { ...S.newSection(k.key), content: { ...content(k.key), ...(k.key === 'president' ? { name: 'The president', sign: 'Press briefing', photo: S.newSection(k.key).content.photo } : {}) }, layout: l, look: looks[n % looks.length].key, type: faces[(n * 7) % faces.length].key, starter: undefined }; };
      const list = arrangement === 'stack' ? [own()] : [own(), own()], compose = () => composeSections({ live, library, design: design === 'classic' ? null : design, pageNumber: 4, sections: list, arrangement });
      let made = compose(); // too much for the space: take entries off until every layout can be built
      while (made.sections.some((s, i) => !s.ok && list[i].content.items.length > 1)) { made.sections.forEach((s, i) => { if (!s.ok && list[i].content.items.length > 1) list[i].content.items.pop(); }); made = compose(); }
      cases.push({ name: `${k.key}/${l}/${arrangement}`, made });
    }
    const mine = cases.filter((_, i) => i % parts === part - 1), worker = new Worker('/compiler/worker.js'), waiting = new Map(); let next = 0;
    worker.onmessage = ({ data }) => { if (data.progress) return; const w = waiting.get(data.id); waiting.delete(data.id); data.error ? w[1](Error(data.error)) : w[0](data.result); };
    const call = (message) => new Promise((resolve, reject) => { const id = ++next; waiting.set(id, [resolve, reject]); worker.postMessage({ ...message, id }); });
    const base64 = (bytes) => new Promise((resolve) => { const reader = new FileReader(); reader.onload = () => resolve(reader.result.split(',')[1]); reader.readAsDataURL(new Blob([bytes])); });
    const out = [];
    for (const { name, made } of mine) {
      const over = made.sections.map((s, i) => (s.ok ? null : `${i}: needs ${Math.round(s.need)}`)).filter(Boolean), about = made.sections.map((s) => `${s.layout}@${s.scale} ${Math.round(s.height)}pt`).join(', ');
      if (over.length) { out.push({ name, about, live: 'over', over: over.join(' ') }); continue; }
      const zip = new JSZip(), { template } = made;
      for (const asset of new Set(template.slots.filter((s) => s.asset && s.sectionPhoto).map((s) => s.asset))) zip.file(asset, await (await fetch('/' + asset)).arrayBuffer());
      zip.file('issue.json', JSON.stringify({ schemaVersion: 'ote.designcraft.issue.v1', issue: { id: 'x', volume: 32, number: 2, date: '2025-10-16', year: 2025, title: '' }, articles: [], layoutPlan: { fontProfile: 'portable', pages: [] } }));
      zip.file('templates.json', JSON.stringify({ ...library, templates: [template] })); zip.file('page-plan.json', JSON.stringify({ templateId: template.id, articleIds: [], pageNumber: 4 }));
      try { const built = await call({ type: 'compile', mode: 'page', recipe: await zip.generateAsync({ type: 'uint8array' }) }); out.push({ name, about, live: 'fits', engine: built.status, message: built.status === 'completed' ? '' : ((built.message ?? '').slice(0, 60) + ' ' + JSON.stringify((built.preflight?.issues ?? []).filter((i) => i.severity === 'error')).slice(0, 900)), pdf: shots && built.pdf ? await base64(built.pdf) : null }); } catch (error) { out.push({ name, about, live: 'fits', engine: 'error', message: error.message.slice(0, 300) }); }
    }
    return { all: cases.length, out };
  }, { design: option('design', 'ote-2025'), kind: option('kind', ''), layout: option('layout', ''), part, parts, shots });
  for (const r of report.out) if (r.pdf) { fs.mkdirSync(shots, { recursive: true }); fs.writeFileSync(path.join(shots, r.name.replaceAll('/', '-') + '.pdf'), Buffer.from(r.pdf, 'base64')); }
  const built = report.out.filter((r) => r.live === 'fits'), bad = built.filter((r) => r.engine !== 'completed');
  for (const r of report.out.filter((x) => x.live === 'over')) console.log(`too long for its space: ${r.name} (${r.over})`);
  for (const r of bad) console.log(`DISAGREES ${r.name}: ${r.about}\n   ${r.message}`);
  console.log(`${built.length - bad.length}/${built.length} pages agree with the engine; ${report.out.length - built.length} did not fit their space; ${report.all} combinations in all`);
  await browser.close(); server.close(); process.exitCode = bad.length ? 1 : 0;
})().catch((e) => { console.error(e); process.exit(1); });
