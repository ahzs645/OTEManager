// Sections: questions and answers, events, people, fact boxes, polls and anything an editor invents.
// A section is content plus a layout, never fixed frames. `solveSection` sets it at the width it is
// given: it measures the words, picks a layout and a size that suit the space, and returns the frames,
// rules and boxes to print with their height. Add an entry, change the width or edit the layout and
// it is solved again.
//
// A layout is a small tree of JSON. Each part has one of these keys:
//   text "{title}"     words, with the entry's fields in braces; left out when they are empty
//   lines [text…]      several texts in one frame           flow [text…]   every entry, one running text in columns
//   stack [part…]      one under another                     row [part…]    side by side, with `widths` [1, 2] or "70pt"
//   each part          the part once per entry, in `columns` ("auto" adds one per `min` points)
//   box part           a box round a part: fill, tint, stroke, radius, pad, width, align, line, tail
//   photo "{photo}"    rule 1    bar "{value}"    space 8    use "head" / "foot"
//   choose [part…]     the first one whose `from` / `to` (points of width) and `if` are met
// Any part can carry from, to, if and unless. That is how one layout serves a column and a full page.
import { composeSource, utf8Length } from './markdown-story.js';
import { SECTION_LAYOUTS, kindOf, lookOf, typeOf } from './section-kinds.js';
import { fontChoice } from './type-choices.js';

export const SECTION_VERSION = 1;
export const SECTION_LIMITS = { items: 60, parts: 400, code: 12000 };
const round = (v) => Math.round(v * 100) / 100;
const INKS = { 'ote-2025': 'OTE 2025 Ink Green', 'ote-2024': 'OTE 2024 Green' };
const SIZES = { story: [1, 0.94, 0.88], page: [1.6, 1.45, 1.32, 1.24, 1.16, 1.1, 1.05, 1, 0.94, 0.88] };

// ---- the layout language ------------------------------------------------------------------------------

const COMMON = ['from', 'to', 'if', 'unless'];
const NODES = {
  text: ['as', 'align', 'ink', 'gap', 'size', 'font', 'caps'], lines: ['align', 'ink'], flow: ['columns', 'min', 'max', 'ink'], stack: ['gap'], row: ['widths', 'gap', 'align'],
  each: ['columns', 'min', 'max', 'gap', 'gutter', 'order', 'rule', 'first', 'equal'], box: ['fill', 'tint', 'stroke', 'radius', 'pad', 'width', 'align', 'line', 'weight', 'dot', 'tail', 'ink'],
  rule: ['fill', 'width', 'tint'], space: [], photo: ['ratio', 'width', 'align'], bar: ['fill', 'height', 'of'], use: ['align'], choose: [],
};
export const TEXT_ROLES = { kicker: 'Small line above', heading: 'Heading', intro: 'Introduction', title: 'Large title', lead: 'Question or name', body: 'Text', quote: 'Spoken words', meta: 'Detail', value: 'Figure', huge: 'Very large figure', number: 'Entry number', small: 'Small print' };
const isNode = (v) => v && typeof v === 'object' && !Array.isArray(v), keyOf = (node) => Object.keys(NODES).find((k) => k in node);
const closest = (word, list) => list.map((w) => [w, distance(word, w)]).sort((a, b) => a[1] - b[1]).find(([, d]) => d <= 2)?.[0];
function distance(a, b) { let row = Array.from({ length: b.length + 1 }, (_, i) => i); for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; } return row[b.length]; }

/** Read a layout an editor wrote. Returns {code} or {error} in words that say what to change. */
export function readLayout(source) {
  if (typeof source !== 'string' || !source.trim()) return { error: 'Write a layout, or start from one of the ready ones.' };
  if (source.length > SECTION_LIMITS.code) return { error: 'This layout is too long.' };
  let code;
  try { code = JSON.parse(source); } catch (error) {
    const at = /position (\d+)/.exec(error.message), line = at ? source.slice(0, Number(at[1])).split('\n').length : null;
    return { error: `${line ? `Line ${line}: ` : ''}this is not complete JSON. Check for a missing comma, quote or bracket.` };
  }
  let count = 0;
  const check = (node, where) => {
    if (++count > SECTION_LIMITS.parts) throw new Error('This layout has too many parts.');
    if (!isNode(node)) throw new Error(`${where} should be a part in braces, such as { "text": "{title}" }.`);
    const all = Object.keys(NODES).filter((k) => k in node), key = all[0], keys = all.filter((k) => k === key || !NODES[key].includes(k)); // `rule` is a part, and an option of “each”
    if (!key) { const guess = Object.keys(node).map((k) => [k, closest(k, Object.keys(NODES))]).find(([, g]) => g); throw new Error(guess ? `“${guess[0]}” is not a part. Did you mean “${guess[1]}”?` : `${where} needs one of: ${Object.keys(NODES).join(', ')}.`); }
    if (keys.length > 1) throw new Error(`One part has both “${keys[0]}” and “${keys[1]}”. Give each its own braces.`);
    for (const option of Object.keys(node)) if (option !== key && !NODES[key].includes(option) && !COMMON.includes(option)) { const guess = closest(option, [...NODES[key], ...COMMON]); throw new Error(`“${option}” does not work on “${key}”.${guess ? ` Did you mean “${guess}”?` : ` It takes: ${[...NODES[key], ...COMMON].join(', ')}.`}`); }
    for (const option of ['from', 'to', 'gap', 'gutter', 'min', 'max', 'radius', 'ratio', 'height', 'of', 'size']) if (option in node && !(Number.isFinite(node[option]) && node[option] >= 0)) throw new Error(`“${option}” should be a number.`);
    if ('tint' in node && !(node.tint >= 0 && node.tint <= 1)) throw new Error('“tint” goes from 0 to 1.');
    if (node.as && !TEXT_ROLES[node.as]) throw new Error(`“${node.as}” is not a kind of text. Use one of: ${Object.keys(TEXT_ROLES).join(', ')}.`);
    if (node.font && !fontChoice(node.font)) throw new Error(`“${node.font}” is not one of the fonts.`);
    if (key === 'use' && !['head', 'foot'].includes(node.use)) throw new Error('“use” takes "head" or "foot".');
    if (['text', 'photo', 'bar'].includes(key) && typeof node[key] !== 'string') throw new Error(`“${key}” should be words in quotes, such as "{title}".`);
    if (['rule', 'space'].includes(key) && !(Number.isFinite(node[key]) && node[key] >= 0)) throw new Error(`“${key}” should be a number of points.`);
    if (['lines', 'flow', 'stack', 'row', 'choose'].includes(key)) {
      if (!Array.isArray(node[key])) throw new Error(`“${key}” should be a list in square brackets.`);
      for (const child of node[key]) { if (['lines', 'flow'].includes(key) && !(isNode(child) && typeof child.text === 'string')) throw new Error(`“${key}” holds only texts.`); check(child, `A part of “${key}”`); }
    }
    if (key === 'row' && node.widths && (!Array.isArray(node.widths) || node.widths.length !== node.row.length || node.widths.some((w) => !(w > 0) && !/^\d+(\.\d+)?pt$/.test(w)))) throw new Error('“widths” needs one width for each part of the row: a share such as 2, or points such as "70pt".');
    if (key === 'each') for (const child of Array.isArray(node.each) ? node.each : [node.each]) check(child, '“each”');
    if (key === 'each' && node.first) check(node.first, '“first”');
    if (key === 'box') check(node.box, '“box”');
  };
  try { check(code, 'The layout'); } catch (error) { return { error: error.message }; }
  return { code };
}
export const layoutCode = (key) => SECTION_LAYOUTS[key]?.code ?? SECTION_LAYOUTS.flow.code;
/** A layout as an editor reads it: short parts stay on one line. */
export function printLayout(value, depth = 0) {
  const short = JSON.stringify(value, null, 1).replace(/\n\s*/g, ' ');
  if (short.length + depth * 2 < 84 || typeof value !== 'object') return short;
  const pad = '  '.repeat(depth + 1), inner = Array.isArray(value) ? value.map((v) => pad + printLayout(v, depth + 1)) : Object.entries(value).map(([k, v]) => `${pad}${JSON.stringify(k)}: ${printLayout(v, depth + 1)}`);
  return `${Array.isArray(value) ? '[' : '{'}\n${inner.join(',\n')}\n${'  '.repeat(depth)}${Array.isArray(value) ? ']' : '}'}`;
}

// ---- content ----------------------------------------------------------------------------------------

const WORDS = /\{([a-zA-Z][a-zA-Z0-9_-]{0,31})\}/g, COUNTERS = new Set(['n', 'count']);
/** Every part an editor can fill: the kind's own, and any new name used in the section's code. */
export function sectionFields(section) {
  const kind = kindOf(section.kind), top = [...kind.top], item = section.fields?.item ? [...section.fields.item] : [...kind.item], read = section.code ? readLayout(section.code) : null;
  const label = (key) => section.fields?.labels?.[key] ?? key[0].toUpperCase() + key.slice(1).replace(/[_-]/g, ' ');
  const visit = (node, inside) => {
    if (Array.isArray(node)) return node.forEach((n) => visit(n, inside));
    if (typeof node === 'string') { for (const [, key] of node.matchAll(WORDS)) if (!COUNTERS.has(key) && ![...top, ...item].some((f) => f.key === key)) (inside ? item : top).push({ key, label: label(key), multiline: true, own: true }); return; }
    if (isNode(node)) for (const [k, v] of Object.entries(node)) visit(v, inside || k === 'each' || k === 'flow');
  };
  if (read?.code) visit(read.code, false);
  return { top, item };
}
const filled = (value) => typeof value === 'string' && value.trim() !== '';
/** Is there anything to print? */
export const sectionWords = (section) => { const { content } = section; return [content.heading, content.kicker, content.intro, content.closing, ...(content.items ?? []).flatMap((i) => Object.values(i))].filter(filled); };

export function newSection(kindKey, extra = {}) {
  const kind = kindOf(kindKey), { items, ...top } = structuredClone(kind.sample);
  return { v: SECTION_VERSION, id: 's' + Math.random().toString(36).slice(2, 10), kind: kind.key, content: { ...top, items }, layout: 'auto', look: kind.look, type: kind.type, starter: true, ...extra };
}
export const layoutsFor = (section) => (kindOf(section.kind).layouts);

const clean = (t) => t.replace(/^\s*(?:\*\*|__|#{1,6}\s*)/, '').replace(/(?:\*\*|__)\s*$/, '').trim();
/** Turn pasted text or a story into entries: "Q:/A:" pairs, questions, dated or numbered lines, or blocks. */
export function readEntries(source, kindKey) {
  const text = String(source ?? '').replace(/\r\n?/g, '\n').trim(), kind = kindOf(kindKey);
  if (!text) return [];
  const lines = text.split('\n'), fields = kind.item.map((f) => f.key), has = (k) => fields.includes(k);
  const question = /^\s*(?:\*\*|__|#{1,6}\s*)*\s*(?:q(?:uestion)?\s*\d*\s*[:.)-]|(?:ote|over the edge)\s*:)\s*/i, answer = /^\s*(?:\*\*|__)*\s*(?:a(?:nswer)?\s*\d*\s*[:.)-])\s*(?:\*\*|__)*\s*/i;
  const entries = [];
  const asks = lines.some((l) => question.test(l)) || (has('title') && has('body') && ['president', 'interview'].includes(kind.key));
  if (asks && has('title')) {
    let entry = null, inside = null;
    for (const line of lines) {
      const bare = clean(line), starts = question.test(line) || (!lines.some((l) => question.test(l)) && /\?\s*$/.test(bare) && (/^\s*(?:\*\*|__|#)/.test(line) || bare.length < 220));
      if (starts) { entry = { title: clean(line.replace(question, '')), body: '' }; entries.push(entry); inside = 'title'; } else if (!entry) continue;
      else if (answer.test(line)) { entry.body = line.replace(answer, '').trim(); inside = 'body'; } else if (inside === 'title' && bare && lines.some((l) => answer.test(l))) entry.title += ' ' + bare;
      else { inside = 'body'; entry.body += (entry.body ? '\n' : '') + line; }
    }
    for (const e of entries) e.body = e.body.replace(/^\n+|\n+$/g, '');
    if (entries.length) return entries.slice(0, SECTION_LIMITS.items);
  }
  const list = lines.map((l) => l.trim()).filter(Boolean), blocks = text.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean), marker = /^(?:[-*•]|\d+[.)])\s+/;
  if (has('value')) {
    const figure = kind.key === 'poll' ? /^(.*?)[\s:–—-]*(\d+(?:\.\d+)?\s*%?)\s*$/ : /^([$€£]?\d[\d,.]*\s?(?:%|percent|million|billion|k)?)\s*[:–—-]?\s+(.*)$/i;
    if (kind.key === 'poll' || kind.key === 'numbers') { for (const l of list) { const m = figure.exec(clean(l.replace(marker, ''))); if (m) entries.push(kind.key === 'poll' ? { title: m[1].trim(), value: m[2].replace(/\s/g, '').replace(/^([\d.]+)$/, '$1%') } : { value: m[1].trim(), body: m[2].trim() }); } if (entries.length) return entries.slice(0, SECTION_LIMITS.items); }
    for (const b of blocks.length > 1 ? blocks : list) { const [first, ...rest] = b.split('\n'), m = /^(.{2,24}?)\s*[:–—|]\s+(.*)$/.exec(clean(first.replace(marker, ''))); entries.push(m ? { value: m[1], title: m[2], ...(rest.length ? { body: rest.join('\n').trim() } : {}) } : { title: clean(first.replace(marker, '')), ...(rest.length ? { body: rest.join('\n').trim() } : {}) }); }
    return entries.slice(0, SECTION_LIMITS.items);
  }
  if (kind.key === 'voices') { for (const b of blocks) { const rows = b.split('\n').map((r) => r.trim()).filter(Boolean), last = rows.length > 1 ? rows.pop().replace(/^[–—-]\s*/, '') : '', [title, ...meta] = last.split(/,\s*/); entries.push({ body: rows.join(' '), ...(title ? { title } : {}), ...(meta.length ? { meta: meta.join(', ') } : {}) }); } return entries.slice(0, SECTION_LIMITS.items); }
  const each = blocks.length > 1 && blocks.some((b) => b.includes('\n')) ? blocks : list.length > 1 && list.every((l) => l.length < 160) ? list : blocks;
  for (const b of each) {
    const [first, ...rest] = b.split('\n'), bare = clean(first.replace(marker, '')), m = /^(.{2,48}?)\s*[:–—|]\s+(.*)$/.exec(bare);
    if (rest.length) entries.push({ ...(m && has('meta') ? { title: m[1], meta: m[2] } : { [has('title') ? 'title' : 'meta']: bare }), body: rest.join('\n').trim() });
    else if (m) entries.push({ [has('title') ? 'title' : 'meta']: m[1], [has('body') ? 'body' : 'meta']: m[2] });
    else entries.push({ [has('title') && bare.length < 80 ? 'title' : 'body']: bare });
  }
  return entries.slice(0, SECTION_LIMITS.items);
}

// ---- type -------------------------------------------------------------------------------------------

const PLAIN = { composer: 'singleLine', hyphenate: false };
/** The styles a section prints in. Lines are broken one at a time and without hyphens, so the page view and the engine agree. */
function typeSheet({ design, library, section, scale }) {
  const set = typeOf(section.type), houseBody = library.designs?.[design]?.styles?.['OTE Body'] ?? { fontFamily: 'Source Serif 4', fontStyle: 'Regular', size: 10, leading: 12 };
  const sans = design ? 'Helvetica Neue' : 'Source Sans 3', text = Math.min(scale, 1.2), display = scale, accent = section.accent === 'black' ? '[Black]' : INKS[design] ?? 'OTE Green';
  const pick = (key) => { const f = fontChoice(!design && ['barlow-black', 'helvetica-bold', 'helvetica-condensed', 'helvetica-black', 'barlow-extra'].includes(key) && set.key === 'house' ? 'source-sans' : key); return { fontFamily: f.family, fontStyle: f.face, k: f.scale ?? 1 }; };
  const face = (key, size, leading, chars = {}, para = {}) => { const { k, ...f } = pick(key); return { ...f, size: round(size * k), leading: round(size * k * leading), chars, para: { ...PLAIN, spaceAfter: 0, ...para } }; };
  const plain = (fontFamily, fontStyle, size, leading, chars = {}, para = {}) => ({ fontFamily, fontStyle, size: round(size), leading: round(leading), chars, para: { ...PLAIN, spaceAfter: 0, ...para } });
  const together = { keepLinesTogether: true, keepAllLines: true, keepWithNext: 2 }, bodySize = Math.min(houseBody.size, 10) * text, bodyLead = Math.min(houseBody.leading, houseBody.size * 1.3) * text;
  return {
    accent, scale,
    roles: {
      kicker: plain(sans, 'Bold', 8.5 * text, 10.5 * text, { capitalization: 'allCaps', tracking: 40, fill: accent }),
      heading: face(set.heading, 26 * display, 1.02, { fill: section.headingInk === 'accent' ? accent : undefined }),
      title: face(set.lead, 17 * display, 1.12, {}, { ...together, spaceAfter: 4 }),
      intro: plain('Source Serif 4', 'Italic', 11.5 * text, 14.2 * text, {}, { spaceAfter: 2 }),
      lead: face(set.lead, 10.8 * text, 1.2, {}, { ...together, spaceAfter: 2 }),
      body: plain(houseBody.fontFamily, houseBody.fontStyle, bodySize, bodyLead, {}, { spaceAfter: round(3 * text), keepLinesTogether: true, keepFirst: 2, keepLast: 2 }),
      quote: plain('Source Serif 4', 'Italic', 13 * text, 16.4 * text, {}, { spaceAfter: 4 }),
      meta: plain(sans, 'Bold', 8.3 * text, 10.4 * text, { fill: accent }, { ...together, spaceAfter: 2 }),
      value: face(set.heading, 32 * display, 1, { fill: accent }),
      huge: face(set.heading, 78 * display, 0.96, { fill: accent }),
      number: face(set.heading, 20 * text, 1, { fill: accent }),
      small: plain(sans, 'Regular', 8 * text, 10 * text),
    },
  };
}

// ---- solving ----------------------------------------------------------------------------------------

const padOf = (pad = 0) => (Array.isArray(pad) ? (pad.length === 2 ? [pad[0], pad[1], pad[0], pad[1]] : [0, 1, 2, 3].map((i) => pad[i] ?? 0)) : [pad, pad, pad, pad]);
const moved = (part, x, y) => ({ ...part, ...(part.rect ? { rect: [part.rect[0] + x, part.rect[1] + y, part.rect[2] + x, part.rect[3] + y] } : {}), ...(part.points ? { points: part.points.map(([a, b]) => [a + x, b + y]) } : {}) });
const at = (made, x, y) => made.parts.map((p) => moved(p, x, y));

/** Set a section once: one layout, one size. Returns {height, parts, styles, widest, cards}. */
function setSection(ctx, section, code, width, scale, spread) {
  const { live, template, markdownit } = ctx, sheet = typeSheet({ design: ctx.design, library: ctx.library, section, scale }), look = lookOf(section.look), styles = {}, measures = [];
  const content = section.content, items = (content.items ?? []).filter((item) => Object.values(item).some(filled)), top = Object.fromEntries(Object.entries(content).filter(([k]) => k !== 'items')), gapOf = (n) => n * Math.min(1.25, Math.max(0.85, scale)) * spread;
  const swatch = (name, fallback = sheet.accent) => (!name ? fallback : name === 'accent' ? sheet.accent : name === 'black' ? '[Black]' : name === 'paper' ? '[Paper]' : name);
  let ragged = 0;
  const multi = new Set([...sectionFieldsCached(section)].filter((f) => f.multiline).map((f) => f.key));

  const styleFor = (node, scope, size) => {
    const base = sheet.roles[node.as ?? 'body'], own = node.font ? fontChoice(node.font) : null, chars = { ...base.chars }, para = { ...base.para };
    if (node.ink) chars.fill = swatch(node.ink);
    if (scope.ink && node.ink !== 'paper') chars.fill = scope.ink; // on a dark box every text is light
    if (chars.fill === undefined) delete chars.fill;
    if (node.align ?? scope.align) para.align = node.align ?? scope.align;
    if (node.caps) chars.capitalization = 'allCaps';
    if (node.gap !== undefined) para.spaceAfter = round(gapOf(node.gap));
    if (node.space) para.spaceBefore = round(node.space);
    if (node.last) para.spaceAfter = 0;
    const s = size ?? (node.size ? node.size * Math.min(scale, 1.2) : base.size), def = { ...base, ...(own ? { fontFamily: own.family, fontStyle: own.face } : {}), size: round(s), leading: round(base.leading * s / base.size), chars, para };
    const id = JSON.stringify(def), known = Object.keys(styles).find((k) => styles[k].id === id);
    if (known) return known;
    const name = node.as ?? 'body'; let key = name; for (let i = 2; styles[key]; i++) key = `${name} ${i}`;
    styles[key] = { id, def };
    return key;
  };
  const fill = (value, scope) => {
    let any = false, keys = 0;
    const out = value.replace(WORDS, (_, key) => { keys++; const v = key === 'n' ? String(scope.n ?? '') : key === 'count' ? String(items.length) : scope.values[key]; if (COUNTERS.has(key) ? scope.n : filled(v)) any = true; return typeof v === 'string' ? v.trim() : ''; });
    return keys && !any ? '' : out.trim();
  };
  /** Several texts as one frame's rich text. Later parts keep their own styles. */
  const compose = (nodes, scope) => {
    let text = '', bytes = 0; const paras = [], spans = [];
    for (const { node, scope: own } of nodes.map((n) => (n.scope ? n : { node: n, scope }))) {
      if (!allowed(node, own, Infinity)) continue;
      const words = fill(node.text, own); if (!words) continue;
      const only = /^\{(\w[\w-]*)\}$/.exec(node.text), rich = only && multi.has(only[1]) ? composeSource(words, 'markdown', markdownit) : { text: words.replace(/\s*\n\s*/g, ' '), spans: [], paragraphs: [] };
      if (text) { text += '\n'; bytes += 1; }
      const list = rich.paragraphs.length ? rich.paragraphs : [{ start: 0, end: utf8Length(rich.text), style: 'OTE Body' }];
      paras.push(...list.map((p, i) => ({ start: p.start + bytes, end: p.end + bytes, node, scope: own, style: p.style, first: !i })));
      // Bold and italic keep their meaning only in faces that have them.
      const plain = !['body', 'intro', 'small', 'quote'].includes(node.as ?? 'body') || node.font;
      spans.push(...rich.spans.filter((s) => s.kind === 'link' || !plain).map((s) => ({ ...s, start: s.start + bytes, end: s.end + bytes })));
      text += rich.text; bytes += utf8Length(rich.text);
    }
    return { text, paras, spans };
  };
  const setText = (nodes, scope, w, { columns = 1, starts = null } = {}) => {
    const { text, paras, spans } = compose(nodes, scope);
    if (!text) return null;
    // A heading takes the largest size that sets it in two lines.
    const only = nodes.length === 1 && !nodes[0].scope && !nodes[0].size && ['heading', 'value', 'huge'].includes(nodes[0].as) ? nodes[0].as : null;
    const build = (size) => ({ columns, text, spans, paras: paras.map((p, i) => {
      const gap = starts?.has(p.scope) && p.first && p.node === firstOf(paras, p.scope) && i ? starts.get(p.scope) : 0;
      return { start: p.start, end: p.end, style: p.style === 'OTE Body' || !['OTE Quote', 'OTE Code'].includes(p.style) ? styleFor({ ...p.node, ...(gap ? { space: gap } : {}), ...(i === paras.length - 1 ? { last: true } : {}) }, p.scope, size) : p.style };
    }) });
    const measure = (part, width) => live.measureRich(part, Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, v.def])), template, width);
    let size;
    if (only) {
      const base = sheet.roles[only], sizes = only === 'heading' ? [section.headingSize ? section.headingSize : null, ...[1.7, 1.45, 1.25, 1.1, 1, 0.88, 0.76, 0.66, 0.56].map((k) => base.size * k)].filter(Boolean) : [1, 0.85, 0.72, 0.6, 0.5, 0.42].map((k) => base.size * k);
      const terms = [...new Set(text.split(/\s+/))], whole = (part) => terms.every((term) => measure({ ...part, text: term, spans: [], paras: [{ start: 0, end: utf8Length(term), style: part.paras[0].style }] }, w).lines === 1);
      size = sizes.find((s) => (s === section.headingSize) || ((only !== 'heading' || s <= Math.max(17, w / 7.5)) && measure(build(s), w).lines <= (only === 'heading' ? 2 : 1) && whole(build(s)))) ?? sizes.at(-1);
    }
    const part = build(size), result = columns > 1 ? live.balanceRich(part, stylesOf(styles), template, w) : measure(part, w);
    if (paras.some((p) => (p.node.as ?? 'body') === 'body')) measures.push((w - (columns - 1) * live.gutter) / columns / (sheet.roles.body.size * 0.47));
    return { h: result.height, wide: result.widest, parts: [{ t: 'text', rect: [0, 0, w, result.height], ...part }] };
  };
  const firstOf = (paras, scope) => paras.find((p) => p.scope === scope)?.node;
  const allowed = (node, scope, w) => (node.from === undefined || w >= node.from) && (node.to === undefined || w < node.to) && (node.if === undefined || Boolean(fill(node.if, scope) || (scope.values[node.if] && !WORDS.test(node.if)))) && (node.unless === undefined || !(fill(node.unless, scope) || scope.values[node.unless]));
  const columnsFor = (node, w, count) => {
    const gutter = node.gutter ?? live.gutter + 2, wanted = node.columns === 'auto' && section.columns ? section.columns : node.columns;
    const n = wanted === 'auto' ? Math.floor((w + gutter) / ((node.min ?? 160) * Math.min(1.2, Math.max(0.9, scale)) + gutter)) : wanted ?? 1;
    return Math.max(1, Math.min(n, node.max && wanted === 'auto' ? node.max : 12, count, Math.max(1, Math.floor((w + gutter) / (54 + gutter)))));
  };

  const build = (node, w, scope) => {
    if (!node || !allowed(node, scope, w) || w < 8) return null;
    const key = keyOf(node);
    if (key === 'text') return setText([node], scope, w);
    if (key === 'lines') return setText(node.lines.map((n) => ({ ...n, align: n.align ?? node.align, ink: n.ink ?? node.ink })), scope, w);
    if (key === 'use') return build(node.use === 'head' ? headOf(node.align) : T('{closing}', 'small', node.align ? { align: node.align } : {}), w, scope);
    if (key === 'choose') { for (const option of node.choose) if (allowed(option, scope, w)) return build(option, w, scope); return null; }
    if (key === 'space') return { h: gapOf(node.space), parts: [] };
    if (key === 'rule') return { h: node.rule, parts: [{ t: 'box', rect: [0, 0, w * (node.width ?? 1), node.rule], fill: scope.ink ?? swatch(node.fill), ...(node.tint ? { tint: node.tint } : {}) }] };
    if (key === 'photo') {
      const path = fill(node.photo, scope); if (!path) return null;
      const wide = Math.min(w, node.width ? (node.width <= 1 ? w * node.width : node.width) : w), h = wide / (node.ratio || 1), x = node.align === 'right' ? w - wide : node.align === 'center' ? (w - wide) / 2 : 0;
      return { h, parts: [{ t: 'photo', rect: [x, 0, x + wide, h], path }] };
    }
    if (key === 'bar') {
      const read = (v) => parseFloat(String(v ?? '').replace(/,/g, '')) || 0, value = read(fill(node.bar, scope)), field = /\{([\w-]+)\}/.exec(node.bar)?.[1], most = Math.max(...items.map((i) => read(i[field])), 0.0001);
      const of = node.of ?? (/%/.test(fill(node.bar, scope)) || most <= 100 ? 100 : most), h = node.height ?? round(9 * Math.min(scale, 1.4)), full = Math.max(0, Math.min(1, value / of)) * w, colour = scope.ink ?? swatch(node.fill);
      return { h, parts: [scope.ink ? { t: 'box', rect: [0.25, 0.25, w - 0.25, h - 0.25], stroke: { weight: 0.5, swatch: colour } } : { t: 'box', rect: [0, 0, w, h], fill: colour, tint: 0.14 }, ...(full > 0.5 ? [{ t: 'box', rect: [0, 0, full, h], fill: colour }] : [])] };
    }
    if (key === 'stack') {
      const parts = []; let y = 0;
      for (const child of node.stack) { const made = build(child, w, scope); if (!made) continue; if (parts.length || y) y += gapOf(node.gap ?? 8); parts.push(...at(made, 0, y)); y += made.h; }
      return y ? { h: y, parts } : null;
    }
    if (key === 'row') {
      const gap = node.gap ?? 12; let list = node.row.map((child, i) => ({ child, width: node.widths?.[i] ?? 1 })), made;
      const split = () => { const fixed = list.reduce((n, c) => n + (typeof c.width === 'string' ? parseFloat(c.width) * Math.min(1.25, Math.max(0.9, scale)) : 0), 0), shares = list.reduce((n, c) => n + (typeof c.width === 'string' ? 0 : c.width), 0), room = w - gap * (list.length - 1) - fixed; return list.map((c) => (typeof c.width === 'string' ? parseFloat(c.width) * Math.min(1.25, Math.max(0.9, scale)) : room * c.width / (shares || 1))); };
      // An empty part, such as a missing portrait, gives its width to the others.
      for (;;) { const widths = split(); made = list.map((c, i) => build(c.child, widths[i], scope)); const empty = made.map((m) => !m); if (!empty.includes(true)) { list = list.map((c, i) => ({ ...c, w: widths[i] })); break; } list = list.filter((_, i) => !empty[i]); if (!list.length) return null; if (list.every((c) => typeof c.width === 'string')) list.at(-1).width = 1; }
      const h = Math.max(...made.map((m) => m.h)), parts = []; let x = 0;
      made.forEach((m, i) => { const y = node.align === 'middle' ? (h - m.h) / 2 : node.align === 'bottom' ? h - m.h : 0; parts.push(...at(m, x, y)); x += list[i].w + gap; });
      return { h, parts };
    }
    if (key === 'box') {
      const pad = padOf(node.pad ?? 10).map((p) => p * Math.min(1.25, Math.max(0.9, scale))), stroke = node.stroke ?? 0, edge = stroke / 2;
      // Words on a solid colour are light, on a tint dark, whatever surrounds the box.
      const light = !node.fill || node.fill === 'paper' || (node.tint !== undefined && node.tint < 0.55), ink = node.ink ? swatch(node.ink) : !node.fill ? scope.ink : light ? undefined : '[Paper]', own = { ...scope, ink };
      let bw = Math.min(w, typeof node.width === 'string' && node.width !== 'fit' ? parseFloat(node.width) : (node.width === 'fit' ? 1 : node.width ?? 1) * w), inner = build(node.box, bw - pad[1] - pad[3], own); if (!inner) return null;
      if (node.width === 'fit' && inner.wide) { bw = Math.min(w, inner.wide + 1.5 + pad[1] + pad[3]); inner = build(node.box, bw - pad[1] - pad[3], own); }
      const x = node.align === 'right' ? w - bw : node.align === 'center' ? (w - bw) / 2 : 0, h = inner.h + pad[0] + pad[2], tail = node.tail ? 9 : 0, parts = [], colour = node.fill ? swatch(node.fill) : null;
      if (node.fill || stroke) parts.push({ t: 'box', grow: true, rect: [x + edge, edge, x + bw - edge, h - edge], ...(colour ? { fill: colour, ...(node.tint !== undefined ? { tint: node.tint } : {}) } : {}), ...(stroke ? { stroke: { weight: stroke, swatch: scope.ink ?? sheet.accent } } : {}), ...(node.radius ? { radius: Math.min(node.radius, h / 2, bw / 2) } : {}) });
      if (tail) { const tx = node.tail === 'right' ? x + bw - 26 : x + 14, tip = node.tail === 'right' ? tx + 14 : tx - 2, y = h - edge - (stroke ? stroke : 0.4); parts.push({ t: 'shape', points: [[tx, y], [tip, h + tail], [tx + 12, y]], fill: colour ?? '[Paper]', ...(node.tint !== undefined ? { tint: node.tint } : {}), ...(stroke ? { stroke: { weight: stroke, swatch: scope.ink ?? sheet.accent }, open: true } : {}) }); }
      if (node.line) {
        const weight = node.weight ?? 1, colour2 = scope.ink ?? sheet.accent, dot = node.dot ? 7 : 0, off = dot ? (dot - weight) / 2 : 0;
        parts.push(node.line === 'top' ? { t: 'box', rect: [x, off, x + bw, off + weight], fill: colour2 } : { t: 'box', grow: true, rect: [x + off, 0, x + off + weight, h], fill: colour2 });
        if (dot) parts.push({ t: 'box', rect: node.line === 'top' ? [x, 0, x + dot, dot] : [x, 2, x + dot, 2 + dot], fill: colour2, radius: dot / 2 });
      }
      parts.push(...at(inner, x + pad[3], pad[0]));
      return { h: h + tail, parts, grow: tail ? null : h };
    }
    if (key === 'flow') {
      if (!items.length) return null;
      const n = columnsFor(node, w, 6), scopes = items.map((values, i) => ({ ...scope, values: { ...top, ...values }, n: i + 1, ...(node.ink ? { ink: swatch(node.ink) } : {}) }));
      return setText(scopes.flatMap((own) => node.flow.map((child) => ({ node: child, scope: own }))), scope, w, { columns: n, starts: new Map(scopes.map((own) => [own, round(gapOf(7))])) });
    }
    if (key === 'each') {
      const shapes = Array.isArray(node.each) ? node.each : [node.each], scopes = items.map((values, i) => ({ ...scope, values: { ...top, ...values }, n: i + 1 })), gap = gapOf(node.gap ?? 11), gutter = node.gutter ?? live.gutter + 2;
      const parts = []; let y = 0, rest = scopes;
      if (node.first && scopes.length > 1) { const made = build(node.first, w, scopes[0]); if (made) { parts.push(...at(made, 0, 0)); y = made.h + gap * 1.2; rest = scopes.slice(1); } }
      const count = columnsFor(node, w, Math.max(1, rest.length)), cw = (w - gutter * (count - 1)) / count, made = rest.map((own, i) => build(shapes[i % shapes.length], cw, own)).filter(Boolean);
      if (!made.length) return parts.length ? { h: y, parts } : null;
      const rule = node.rule ? (typeof node.rule === 'number' ? node.rule : 0.5) : 0, between = rule ? gap / 2 : gap, line = (x, top) => ({ t: 'box', rect: [x, top, x + cw, top + rule], fill: scope.ink ?? sheet.accent });
      if (node.order === 'down' && count > 1) {
        const columns = balance(made.map((m) => m.h), count, gap); let k = 0; const start = y;
        columns.forEach((size, c) => { let top = start; for (let i = 0; i < size; i++, k++) { if (i) { top += gap; if (rule) parts.push(line(c * (cw + gutter), top - gap / 2)); } parts.push(...at(made[k], c * (cw + gutter), top)); top += made[k].h; } y = Math.max(y, top); });
        return { h: y, parts };
      }
      if (count > 1 && made.length % count) ragged = Math.max(ragged, 1 - (made.length % count) / count);
      for (let i = 0; i < made.length; i += count) {
        const rowItems = made.slice(i, i + count), h = Math.max(...rowItems.map((m) => m.h));
        if (i) { y += between; if (rule) { rowItems.forEach((_, c) => parts.push(line(c * (cw + gutter), y))); y += between; } }
        rowItems.forEach((m, c) => parts.push(...at(node.equal && m.grow ? { parts: m.parts.map((p, k) => (p.grow && !k ? { ...p, rect: [p.rect[0], p.rect[1], p.rect[2], p.rect[3] + h - m.h] } : p)) } : m, c * (cw + gutter), y)));
        y += h;
      }
      return { h: y, parts };
    }
    return null;
  };
  const headOf = (own) => {
    const align = section.headingAlign ?? own, heading = T('{heading}', 'heading', align ? { align } : {}), aligned = align ? { align } : {};
    const title = look.band ? { box: { ...heading, ink: 'paper' }, fill: 'accent', pad: [7, 9] } : look.tab ? { box: { ...heading, ink: 'paper', size: 14 }, fill: 'accent', pad: [4, 9], width: 'fit' } : heading;
    return { stack: [T('{kicker}', 'kicker', aligned), title, T('{intro}', 'intro', aligned)], gap: 5 };
  };
  const inside = look.top || look.bottom ? { stack: [...(look.top ? [look.top] : []), code, ...(look.bottom ? [look.bottom] : [])], gap: look.tab ? 0.01 : 8 } : code;
  const made = build(look.wrap ? { box: inside, ...look.wrap } : inside, width, { values: top }) ?? { h: 0, parts: [] };
  return { height: round(made.h), parts: made.parts, styles: stylesOf(styles), measures, ragged };
}
const T = (value, as, extra) => ({ text: value, as, ...extra });
const stylesOf = (styles) => Object.fromEntries(Object.entries(styles).map(([k, v]) => [k, v.def]));
const fieldCache = new WeakMap();
const sectionFieldsCached = (section) => { let f = fieldCache.get(section); if (!f) { const { top, item } = sectionFields(section); f = [...top, ...item]; fieldCache.set(section, f); } return f; };

/** Cut a run of heights into columns so the deepest is as short as it can be. */
function balance(heights, count, gap) {
  let lo = Math.max(...heights), hi = heights.reduce((a, b) => a + b + gap, 0);
  const cut = (limit) => { const out = []; let n = 0, sum = 0; for (const h of heights) { if (n && sum + gap + h > limit + 0.01) { out.push(n); n = 0; sum = 0; } sum += (n ? gap : 0) + h; n++; } out.push(n); return out; };
  for (let i = 0; i < 30; i++) { const mid = (lo + hi) / 2; if (cut(mid).length <= count) hi = mid; else lo = mid; }
  return cut(hi);
}

const solved = new WeakMap();
/**
 * Set a section in a space. ctx: {live, library, design, template, markdownit}. options: {height (most it may take), page (it has a page to fill)}.
 * Returns {ok, height, need, parts, styles, layout, scale, problem?}. The same question is answered from a cache.
 */
export function solveSection(ctx, section, width, { height = Infinity, page = false } = {}) {
  const key = JSON.stringify([section, round(width), Number.isFinite(height) ? Math.round(height) : 0, page, ctx.design]);
  let cache = solved.get(ctx.live); if (!cache) { cache = new Map(); solved.set(ctx.live, cache); }
  if (cache.has(key)) return cache.get(key);
  const own = section.code ? readLayout(section.code) : null;
  if (own?.error) { const out = { ok: false, height: 40, need: 40, parts: [], styles: {}, layout: 'code', scale: 1, problem: own.error }; cache.set(key, out); return out; }
  const list = own ? [['code', own.code]] : (section.layout && section.layout !== 'auto' && SECTION_LAYOUTS[section.layout] ? [section.layout] : layoutsFor(section)).map((k) => [k, layoutCode(k)]);
  const sizes = section.size ? [section.size] : page ? SIZES.page : SIZES.story, tries = [];
  let least = Infinity;
  const attempt = (index, layout, code, scale) => {
    const made = setSection(ctx, section, code, width, scale, 1), fits = made.height <= height + 0.01, fill = Number.isFinite(height) ? made.height / height : 1;
    const cpl = made.measures.length ? made.measures.reduce((a, b) => a + b, 0) / made.measures.length : 45;
    const cost = index * 0.14 + Math.max(0, 30 - cpl) * 0.07 + Math.max(0, cpl - 80) * 0.035 + made.ragged * 0.5 + (fits ? 0 : 60 + fill * 10) + (page ? Math.max(0, 0.94 - Math.min(1, fill)) * 1.6 : 0) + Math.abs(1 - Math.min(scale, 1)) * 3 + Math.max(0, scale - 1.2) * 0.4;
    tries.push({ ...made, layout, code, scale, fits, cost });
    if (fits) least = Math.min(least, cost);
    return fits;
  };
  for (const [index, [layout, code]] of list.entries()) {
    if (index * 0.14 >= least) break; // no later layout can do better than one already found
    // What is too long at the smallest size is too long at every size.
    if (sizes.length > 1 && !attempt(index, layout, code, sizes.at(-1))) continue;
    for (const scale of sizes.length > 1 ? sizes.slice(0, -1) : sizes) if (attempt(index, layout, code, scale)) break;
  }
  let best = tries.sort((a, b) => a.cost - b.cost)[0];
  // On a page of its own a short section opens its spacing before it leaves white below.
  if (page && best.fits && best.height < height * 0.97) for (const spread of [2.2, 1.9, 1.6, 1.4, 1.2]) { const open = setSection(ctx, section, best.code, width, best.scale, spread); if (open.height <= height) { best = { ...best, ...open }; break; } }
  const out = { ok: best.fits && best.parts.length > 0, height: best.height, need: best.height, parts: best.parts, styles: best.styles, layout: best.layout, scale: best.scale, ...(best.parts.length ? {} : { problem: 'This section is empty' }) };
  if (cache.size > 1500) cache.clear();
  cache.set(key, out);
  return out;
}

/** The frames a solved section prints: one block with its text, rules and boxes, and its photos as ordinary picture frames. */
export function sectionSlots(made, rect, id, section) {
  const [x, y] = rect, box = (r) => [round(r[0] + x), round(r[1] + y), round(r[2] + x), round(r[3] + y)], parts = [], photos = [], used = new Set();
  for (const part of made.parts) {
    if (part.t === 'photo') { photos.push({ id: `${id}-photo-${photos.length + 1}`, role: 'photo', asset: part.path, assetRoot: 'issue', sectionPhoto: id, fit: 'cover', focus: section.focus?.[part.path] ?? { x: 0.5, y: 0.35 }, rect: box(part.rect) }); continue; }
    if (part.t === 'text') { for (const p of part.paras) used.add(p.style); parts.push({ t: 'text', rect: box(part.rect), columns: part.columns, text: part.text, paras: part.paras, spans: part.spans }); continue; }
    const { grow, ...rest } = part;
    parts.push({ ...rest, ...(part.rect ? { rect: box(part.rect) } : { points: part.points.map(([a, b]) => [round(a + x), round(b + y)]) }) });
  }
  const styles = Object.fromEntries(Object.entries(made.styles).filter(([k]) => used.has(k)));
  return [{ id, role: 'piece', rect: box([0, 0, rect[2] - rect[0], rect[3] - rect[1]]), text: String(section.content.heading ?? ''), drawn: { v: SECTION_VERSION, layout: made.layout, scale: made.scale, styles, parts, ...(made.ok ? {} : { over: round(Math.max(0, made.need - (rect[3] - rect[1]))), ...(made.problem ? { problem: made.problem } : {}) }) } }, ...photos];
}

/** What the engine needs from a frame drawn by this module; checked again before anything is built. */
export function checkDrawn(slot, width, height) {
  const { drawn } = slot, inside = (r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[0] >= 0 && r[1] >= 0 && r[2] > r[0] && r[3] > r[1] && r[2] <= width && r[3] <= height;
  if (!drawn || drawn.v !== SECTION_VERSION || !Array.isArray(drawn.parts) || drawn.parts.length > SECTION_LIMITS.parts) throw new Error(`Section ${slot.id} has no valid drawing`);
  if (drawn.over !== undefined) throw new Error(`Section “${slot.text || slot.id}” does not fit its space${drawn.problem ? `: ${drawn.problem}` : ''}`);
  for (const part of drawn.parts) {
    if (part.t === 'shape' ? !(Array.isArray(part.points) && part.points.length >= 3 && part.points.length <= 12 && part.points.every((p) => p.every(Number.isFinite) && p[0] >= 0 && p[0] <= width && p[1] >= 0 && p[1] <= height)) : !inside(part.rect)) throw new Error(`Section “${slot.text || slot.id}” runs off the page`);
    if (part.t === 'text' && (typeof part.text !== 'string' || !part.text || part.paras.some((p) => !drawn.styles[p.style] && !['OTE Quote', 'OTE Code'].includes(p.style)))) throw new Error(`Section “${slot.text || slot.id}” has text without a style`);
  }
  return drawn;
}
