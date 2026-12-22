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
//   art "mascot"       a piece of the paper's own artwork (section-art.js), with words on it when `with` is given
// A box can also take a printed bubble `shape`, a paper `grid`, `art` behind it and a `turn` in degrees. A gap
// below zero lays one part over the next, and `front` keeps a part on top.
//   choose [part…]     the first one whose `from` / `to` (points of width) and `if` are met
// Any part can carry from, to, if and unless. That is how one layout serves a column and a full page.
import { composeSource, utf8Length } from './markdown-story.js';
import { SECTION_LAYOUTS, kindOf, lookOf, typeOf } from './section-kinds.js';
import { BUBBLES, PRINTED_PORTRAITS, SECTION_ART } from './section-art.js';
import { fontChoice } from './type-choices.js';

export const SECTION_VERSION = 1;
export const SECTION_LIMITS = { items: 60, parts: 400, code: 40000 };
const round = (v) => Math.round(v * 100) / 100;
const INKS = { 'ote-2025': 'OTE 2025 Ink Green', 'ote-2024': 'OTE 2024 Green' };
const SIZES = { story: [1, 0.94, 0.88] };

// ---- the layout language ------------------------------------------------------------------------------

const COMMON = ['from', 'to', 'if', 'unless', 'front'];
const NODES = {
  text: ['as', 'align', 'ink', 'gap', 'size', 'leading', 'font', 'caps', 'accent'], lines: ['align', 'ink'], flow: ['columns', 'min', 'max', 'ink'], stack: ['gap'], row: ['widths', 'gap', 'align'],
  each: ['take', 'columns', 'min', 'max', 'gap', 'gutter', 'order', 'rule', 'first', 'equal'], box: ['fill', 'tint', 'stroke', 'radius', 'pad', 'width', 'align', 'line', 'weight', 'dot', 'tail', 'ink', 'shape', 'grid', 'art', 'turn', 'grow'],
  rule: ['fill', 'width', 'tint', 'dash'], space: [], photo: ['ratio', 'width', 'align', 'stand', 'scene', 'with', 'pad', 'taped'], art: ['width', 'align', 'with', 'pad', 'turn'], bar: ['fill', 'height', 'of'], use: ['align'], choose: [],
};
export const TEXT_ROLES = { kicker: 'Small line above', heading: 'Heading', intro: 'Introduction', title: 'Large title', lead: 'Question or name', body: 'Text', quote: 'Spoken words', meta: 'Detail', value: 'Figure', huge: 'Very large figure', number: 'Entry number', small: 'Small print' };
const COLOURS = ['accent', 'black', 'paper', 'mint', 'cream'], NOTES = { mint: 'OTE Mint', cream: 'OTE Cream' };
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
    for (const option of ['from', 'to', 'leading', 'grow', 'gutter', 'min', 'max', 'radius', 'ratio', 'height', 'of', 'size']) if (option in node && !(Number.isFinite(node[option]) && node[option] >= 0)) throw new Error(`“${option}” should be a number.`);
    for (const option of ['gap', 'turn']) if (option in node && !(Number.isFinite(node[option]) && Math.abs(node[option]) <= 200)) throw new Error(`“${option}” should be a number.`);
    for (const option of ['fill', 'ink']) if (option in node && !COLOURS.includes(node[option])) throw new Error(`“${node[option]}” is not one of the colours: ${COLOURS.join(', ')}.`);
    if (node.shape !== undefined && !BUBBLES[node.shape]) throw new Error(`“${node.shape}” is not a shape. Use one of: ${Object.keys(BUBBLES).join(', ')}.`);
    if (node.take !== undefined && !['first', 'rest'].includes(node.take)) throw new Error('“take” is "first" or "rest".');
    if (node.grid !== undefined && !['lines', 'dashes'].includes(node.grid)) throw new Error('“grid” takes "lines" or "dashes".');
    if (node.art !== undefined && !SECTION_ART[node.art]) throw new Error(`“${node.art}” is not one of the pieces of artwork: ${Object.keys(SECTION_ART).join(', ')}.`);
    if (node.accent !== undefined && !(isNode(node.accent) && Number.isInteger(node.accent.words) && (!node.accent.font || fontChoice(node.accent.font)))) throw new Error('“accent” needs a number of words, such as { "words": 2, "font": "salted" }. Below zero it counts from the end.');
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
    if (node.with) check(node.with, '“with”');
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

const WORDS = /\{([a-zA-Z][a-zA-Z0-9_-]{0,31})\}/g, COUNTERS = new Set(['n', 'count', 'first', 'only', 'many']);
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
function typeSheet({ design, library, section, scale, most = 1.2 }) {
  const set = typeOf(section.type), houseBody = library.designs?.[design]?.styles?.['OTE Body'] ?? { fontFamily: 'Source Serif 4', fontStyle: 'Regular', size: 10, leading: 12 };
  const sans = design ? 'Helvetica Neue' : 'Source Sans 3', text = Math.min(scale, most), display = scale, accent = section.accent === 'black' ? '[Black]' : INKS[design] ?? 'OTE Green';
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

const turned = ([x, y], deg, [cx, cy]) => { const a = deg * Math.PI / 180, dx = x - cx, dy = y - cy; return [cx + dx * Math.cos(a) - dy * Math.sin(a), cy + dx * Math.sin(a) + dy * Math.cos(a)]; };
/** Turn a part, clockwise in degrees, about a point. Frames keep their size and carry the angle; outlines are turned themselves. */
function turnPart(part, deg, about) {
  const spin = (p) => p && turned(p, deg, about);
  if (part.points) return { ...part, points: part.points.map(spin), ...(part.curve ? { curve: part.curve.map((h) => h.map(spin)) } : {}) };
  const [x, y, r, b] = part.rect;
  if (part.t === 'box') { const { rect, radius, grow, ...rest } = part; return { ...rest, t: 'shape', points: [[x, y], [r, y], [r, b], [x, b]].map(spin) }; }
  const [cx, cy] = spin([(x + r) / 2, (y + b) / 2]), w = (r - x) / 2, h = (b - y) / 2;
  return { ...part, rect: [cx - w, cy - h, cx + w, cy + h], turn: (part.turn ?? 0) + deg };
}
/** A printed bubble at another size: everything keeps its distance from the nearest edge. */
function bubble(shape, w, h) {
  const [W, H] = shape.size, kx = Math.min(1, w / W), ky = Math.min(1, h / H), fit = (p) => p && [p[0] <= W / 2 ? p[0] * kx : w - (W - p[0]) * kx, p[1] <= H / 2 ? p[1] * ky : h - (H - p[1]) * ky];
  return { body: shape.body.map(fit), curve: shape.curve?.map((c) => c.map(fit)), tail: shape.tail?.map(fit) };
}
const padOf = (pad = 0) => (Array.isArray(pad) ? (pad.length === 2 ? [pad[0], pad[1], pad[0], pad[1]] : [0, 1, 2, 3].map((i) => pad[i] ?? 0)) : [pad, pad, pad, pad]);
const moved = (part, x, y) => ({ ...part, ...(part.rect ? { rect: [part.rect[0] + x, part.rect[1] + y, part.rect[2] + x, part.rect[3] + y] } : {}), ...(part.points ? { points: part.points.map(([a, b]) => [a + x, b + y]) } : {}), ...(part.curve ? { curve: part.curve.map((h) => h.map((p) => p && [p[0] + x, p[1] + y])) } : {}) });
const at = (made, x, y) => made.parts.map((p) => moved(p, x, y));

/** Set a section once: one layout, one size. Returns {height, parts, styles, widest, cards}. */
/** Layouts made of artwork or printed bubbles grow as a whole; others grow in type and air. */
const measurements = new WeakMap();
const once = (fn) => { const known = new WeakMap(); return (code) => { if (!known.has(code)) known.set(code, fn(JSON.stringify(code))); return known.get(code); }; };
const crafted = once((text) => /"(shape|art)":/.test(text));
/** The smallest a layout may be set: its answers stay near 9 points. The printed designs start large, so they have further to go. */
const smallest = once((text) => { const sizes = [...text.matchAll(/"as":"body"[^{}]*?"size":([\d.]+)/g)].map((m) => Number(m[1])); return sizes.length ? Math.min(0.88, Math.max(0.6, 8.8 / Math.min(...sizes))) : 0.88; });
/** `space` is set when there is a depth to fill: {stretch: points each bubble may add, even: line up neighbours, columns, lead: the first entry runs across}. */
function setSection(ctx, section, code, width, scale, spread, space = null) {
  const whole = Boolean(space) && crafted(code), least = crafted(code) ? smallest(code) : 0.9, most = whole ? 1.8 : space ? 1.45 : 1.2;
  let measured = measurements.get(ctx.live); if (!measured) measurements.set(ctx.live, measured = new Map());
  const { live, template, markdownit } = ctx, sheet = typeSheet({ design: ctx.design, library: ctx.library, section, scale, most }), look = lookOf(section.look), styles = {}, measures = [];
  const content = section.content, items = (content.items ?? []).filter((item) => Object.values(item).some(filled)), top = Object.fromEntries(Object.entries(content).filter(([k]) => k !== 'items')), unit = Math.min(whole ? 2.2 : 1.25, Math.max(least, scale)), gapOf = (n) => (n < 0 ? n * unit : n * Math.min(1.25, Math.max(0.85, scale)) * spread), printed = Boolean(section.code) || section.type === 'printed';
  const swatch = (name, fallback = sheet.accent) => (!name ? fallback : name === 'accent' ? sheet.accent : name === 'black' ? '[Black]' : name === 'paper' ? '[Paper]' : NOTES[name] ?? name);
  let ragged = 0, cramped = false;
  const multi = new Set([...sectionFieldsCached(section)].filter((f) => f.multiline).map((f) => f.key));

  const styleFor = (node, scope, size) => {
    const base = sheet.roles[node.as ?? 'body'], own = node.font && printed ? fontChoice(node.font) : null, chars = { ...base.chars }, para = { ...base.para };
    if (node.ink) chars.fill = swatch(node.ink);
    if (scope.ink && node.ink !== 'paper') chars.fill = scope.ink; // on a dark box every text is light
    if (chars.fill === undefined) delete chars.fill;
    if (node.align ?? scope.align) para.align = node.align ?? scope.align;
    if (node.caps) chars.capitalization = 'allCaps';
    if (node.gap !== undefined) para.spaceAfter = round(gapOf(node.gap));
    if (node.space) para.spaceBefore = round(node.space);
    if (node.last) para.spaceAfter = 0;
    const s = size ?? (node.as === 'heading' && section.headingSize ? section.headingSize : node.size ? Math.max(node.as === 'heading' ? Math.min(15, node.size) : 0, node.size * Math.min(scale, node.as === 'heading' ? Math.max(1.2, most * 0.9) : most)) : base.size), def = { ...base, ...(own ? { fontFamily: own.family, fontStyle: own.face } : {}), size: round(s), leading: round(node.leading ? s * Math.min(2, Math.max(0.9, node.leading)) : base.leading * s / base.size), chars, para };
    const id = JSON.stringify(def), known = Object.keys(styles).find((k) => styles[k].id === id);
    if (known) return known;
    const name = node.as ?? 'body'; let key = name; for (let i = 2; styles[key]; i++) key = `${name} ${i}`;
    styles[key] = { id, def };
    return key;
  };
  const fill = (value, scope) => {
    let any = false, keys = 0;
    const out = value.replace(WORDS, (_, key) => { keys++; const v = key === 'n' ? String(scope.n ?? '') : key === 'count' ? String(items.length) : key === 'first' ? (scope.n === 1 ? '1' : '') : key === 'only' ? (items.length === 1 ? '1' : '') : key === 'many' ? (items.length > 2 ? '1' : '') : scope.values[key]; if (key === 'count' ? scope.n : filled(v)) any = true; return typeof v === 'string' ? v.trim() : ''; });
    return keys && !any ? '' : out.trim();
  };
  /** Several texts as one frame's rich text. Later parts keep their own styles. */
  const compose = (nodes, scope) => {
    let text = '', bytes = 0; const paras = [], spans = [];
    for (const { node, scope: own } of nodes.map((n) => (n.scope ? n : { node: n, scope }))) {
      if (!allowed(node, own, Infinity)) continue;
      const words = fill(node.text, own).replace(/(\S)[ \u00a0]{2,}(?=\S)/g, '$1 '); if (!words) continue; // typed double spaces set as one
      const only = /^\{(\w[\w-]*)\}$/.exec(node.text), rich = only && multi.has(only[1]) ? composeSource(words, 'markdown', markdownit) : { text: words.replace(/\s*\n\s*/g, ' '), spans: [], paragraphs: [] };
      if (text) { text += '\n'; bytes += 1; }
      const list = rich.paragraphs.length ? rich.paragraphs : [{ start: 0, end: utf8Length(rich.text), style: 'OTE Body' }];
      paras.push(...list.map((p, i) => ({ start: p.start + bytes, end: p.end + bytes, node, scope: own, style: p.style, first: !i })));
      // Bold and italic keep their meaning only in faces that have them.
      const plain = !['body', 'intro', 'small', 'quote'].includes(node.as ?? 'body') || (printed && node.font && !['serif', 'helvetica'].includes(node.font));
      spans.push(...rich.spans.filter((s) => s.kind === 'link' || !plain).map((s) => ({ ...s, start: s.start + bytes, end: s.end + bytes })));
      if (node.accent) { // some of the words in another face or colour, counted so an edit keeps them
        const all = [...rich.text.matchAll(/\S+/g)], n = node.accent.words < 0 ? all.length + node.accent.words : Math.min(all.length, node.accent.words);
        if (n > 0) spans.push({ kind: 'accent', start: bytes, end: bytes + utf8Length(rich.text.slice(0, all[n - 1].index + all[n - 1][0].length)), node, scope: own });
      }
      text += rich.text; bytes += utf8Length(rich.text);
    }
    return { text, paras, spans };
  };
  const setText = (nodes, scope, w, { columns = 1, starts = null } = {}) => {
    const { text, paras, spans } = compose(nodes, scope);
    if (!text) return null;
    // A heading takes the largest size that sets it in two lines.
    const only = nodes.length === 1 && !nodes[0].scope && !nodes[0].size && ['heading', 'value', 'huge'].includes(nodes[0].as) ? nodes[0].as : null;
    const accented = (span, size) => {
      if (span.kind !== 'accent') return span;
      const { node, scope: own } = span, face = node.accent.font ? fontChoice(node.accent.font) : null, base = size ?? styles[styleFor(node, own)].def.size, ink = own.ink ?? (node.accent.ink ? swatch(node.accent.ink) : undefined);
      return { start: span.start, end: span.end, kind: 'accent', attrs: { ...(face ? { fontFamily: face.family, fontStyle: face.face } : {}), size: round(node.accent.size ? node.accent.size * Math.min(scale, most) : base * (face?.scale ?? 1)), ...(ink ? { fill: ink } : {}) } };
    };
    const build = (size) => ({ columns, text, spans: spans.map((s) => accented(s, size)), paras: paras.map((p, i) => {
      const gap = starts?.has(p.scope) && p.first && p.node === firstOf(paras, p.scope) && i ? starts.get(p.scope) : 0;
      return { start: p.start, end: p.end, style: p.style === 'OTE Body' || !['OTE Quote', 'OTE Code'].includes(p.style) ? styleFor({ ...p.node, ...(gap ? { space: gap } : {}), ...(i === paras.length - 1 ? { last: true } : {}) }, p.scope, size) : p.style };
    }) });
    // Filling a space asks for the same text at the same size many times over, so each answer is kept.
    const measure = (part, width) => {
      const used = Object.fromEntries([...new Set(part.paras.map((p) => p.style))].filter((k) => styles[k]).map((k) => [k, styles[k].def])), key = `${ctx.design}|${width.toFixed(2)}|${JSON.stringify([part, used])}`, known = measured.get(key);
      if (known) return known;
      const out = live.measureRich(part, used, template, width);
      if (measured.size > 6000) measured.clear();
      measured.set(key, out); return out;
    };
    let size;
    if (only) {
      const base = sheet.roles[only], sizes = only === 'heading' ? [section.headingSize ? section.headingSize : null, ...[1.7, 1.45, 1.25, 1.1, 1, 0.88, 0.76, 0.66, 0.56].map((k) => base.size * k)].filter(Boolean) : [1, 0.85, 0.72, 0.6, 0.5, 0.42].map((k) => base.size * k);
      const terms = [...new Set(text.split(/\s+/))], whole = (part) => terms.every((term) => measure({ ...part, text: term, spans: [], paras: [{ start: 0, end: utf8Length(term), style: part.paras[0].style }] }, w).lines === 1);
      size = sizes.find((s) => (s === section.headingSize) || ((only !== 'heading' || s <= Math.max(17, w / 7.5)) && measure(build(s), w).lines <= (only === 'heading' ? 2 : 1) && whole(build(s)))) ?? sizes.at(-1);
    }
    const part = build(size), result = columns > 1 ? live.balanceRich(part, stylesOf(styles), template, w) : measure(part, w);
    if (paras.some((p) => (p.node.as ?? 'body') === 'body')) { const own = whole && paras.find((p) => (p.node.as ?? 'body') === 'body'); measures.push((w - (columns - 1) * live.gutter) / columns / ((own ? styles[styleFor(own.node, own.scope)].def.size : sheet.roles.body.size) * 0.47)); }
    return { h: result.height, wide: result.widest, parts: [{ t: 'text', rect: [0, 0, w, result.height], ...part }] };
  };
  const firstOf = (paras, scope) => paras.find((p) => p.scope === scope)?.node;
  const allowed = (node, scope, w) => (node.from === undefined || w >= node.from) && (node.to === undefined || w < node.to) && (node.if === undefined || Boolean(fill(node.if, scope) || (scope.values[node.if] && !WORDS.test(node.if)))) && (node.unless === undefined || !(fill(node.unless, scope) || scope.values[node.unless]));
  const columnsFor = (node, w, count) => {
    const gutter = node.gutter ?? live.gutter + 2, wanted = node.columns === 'auto' ? section.columns ?? (space?.columns ? Math.min(space.columns, node.max ?? 12, Math.max(1, Math.floor((w + gutter) / ((node.min ?? 160) * 0.78 + gutter)))) : 'auto') : node.columns;
    const n = wanted === 'auto' ? Math.floor((w + gutter) / ((node.min ?? 160) * Math.min(1.2, Math.max(0.9, scale)) + gutter)) : wanted ?? 1;
    return Math.max(1, Math.min(n, node.max && wanted === 'auto' ? node.max : 12, count, Math.max(1, Math.floor((w + gutter) / (54 + gutter)))));
  };

  const build = (node, w, scope) => {
    if (!node || !allowed(node, scope, w)) return null;
    if (w < 8) { if (JSON.stringify(node).includes('"text":') && filled(fill(JSON.stringify(node).match(/\{\w+\}/g)?.join('') ?? '', scope))) cramped = true; return null; } // words with no room are reported, never dropped
    const key = keyOf(node);
    if (key === 'text') return setText([node], scope, w);
    if (key === 'lines') return setText(node.lines.map((n) => ({ ...n, align: n.align ?? node.align, ink: n.ink ?? node.ink })), scope, w);
    if (key === 'use') return build(node.use === 'head' ? headOf(node.align) : T('{closing}', 'small', node.align ? { align: node.align } : {}), w, scope);
    if (key === 'choose') { for (const option of node.choose) if (allowed(option, scope, w)) return build(option, w, scope); return null; }
    if (key === 'space') return { h: gapOf(node.space), parts: [] };
    if (key === 'rule' && node.dash) return { h: node.rule, parts: [{ t: 'shape', open: true, points: [[0, node.rule / 2], [w * (node.width ?? 1), node.rule / 2]], stroke: { weight: node.rule, swatch: scope.ink ?? swatch(node.fill, '[Black]'), dash: [5, 5] } }] };
    if (key === 'art') return artPart(node, w, scope);
    if (key === 'rule') return { h: node.rule, parts: [{ t: 'box', rect: [0, 0, w * (node.width ?? 1), node.rule], fill: scope.ink ?? swatch(node.fill), ...(node.tint ? { tint: node.tint } : {}) }] };
    if (key === 'photo') {
      let path = fill(node.photo, scope); if (!path) return null;
      if (node.scene) path = PRINTED_PORTRAITS[path]?.scene ?? path;
      const taped = node.taped ? 9 : 0, wide = Math.min(w, node.width ? (node.width <= 1 ? w * node.width : node.width * unit) : w), ratio = node.stand ? PRINTED_PORTRAITS[path]?.ratio ?? section.aspect?.[path] ?? 1 : node.ratio || 1;
      if (node.with || taped) {
        // Words on a photo: it grows when they need more room than its own shape gives.
        const pw = wide - taped * 2, pad = padOf(node.pad ?? 0.06).map((p) => p * pw), inner = node.with ? build(node.with, pw - pad[1] - pad[3], scope) : null, ph = Math.max(pw / ratio * Math.min(1, unit), inner ? inner.h + pad[0] + pad[2] : 0) + (scope.stretch ?? 0) * 1.5, rect = [taped, taped, taped + pw, taped + ph];
        const tape = (cx, cy, deg) => { const { width, height } = SECTION_ART.tape; return { t: 'art', art: 'tape', rect: [cx - width / 2, cy - height / 2, cx + width / 2, cy + height / 2], turn: deg }; };
        return { h: ph + taped * 2, parts: [{ t: 'box', rect, fill: sheet.accent, tint: 0.14 }, { t: 'photo', rect, path }, ...(inner ? at(inner, taped + pad[3], taped + Math.max(pad[0], (ph - inner.h) * (pad[0] / (pad[0] + pad[2] || 1)))) : []), ...(taped ? [tape(42, 23, -24), tape(wide - 34, ph + taped * 2 - 38, -49)] : [])] };
      }
      const h = wide / ratio, x = node.align === 'right' ? w - wide : node.align === 'center' ? (w - wide) / 2 : 0;
      return { h, parts: [{ t: 'photo', rect: [x, 0, x + wide, h], path }] };
    }
    if (key === 'bar') {
      const read = (v) => parseFloat(String(v ?? '').replace(/,/g, '')) || 0, value = read(fill(node.bar, scope)), field = /\{([\w-]+)\}/.exec(node.bar)?.[1], most = Math.max(...items.map((i) => read(i[field])), 0.0001);
      const of = node.of ?? (/%/.test(fill(node.bar, scope)) || most <= 100 ? 100 : most), h = node.height ?? round(9 * Math.min(scale, 1.4)), full = Math.max(0, Math.min(1, value / of)) * w, colour = scope.ink ?? swatch(node.fill);
      return { h, parts: [scope.ink ? { t: 'box', rect: [0.25, 0.25, w - 0.25, h - 0.25], stroke: { weight: 0.5, swatch: colour } } : { t: 'box', rect: [0, 0, w, h], fill: colour, tint: 0.14 }, ...(full > 0.5 ? [{ t: 'box', rect: [0, 0, full, h], fill: colour }] : [])] };
    }
    if (key === 'stack') {
      const parts = [], front = []; let y = 0;
      for (const child of node.stack) { const made = build(child, w, scope); if (!made) continue; if (parts.length || front.length || y) y += gapOf(node.gap ?? 8); (child.front ? front : parts).push(...at(made, 0, y)); y += made.h; }
      return y ? { h: y, parts: [...parts, ...front] } : null;
    }
    if (key === 'row') {
      const gap = node.gap ?? 12; let list = node.row.map((child, i) => ({ child, width: node.widths?.[i] ?? 1 })), made;
      const split = () => { const fixed = list.reduce((n, c) => n + (typeof c.width === 'string' ? parseFloat(c.width) * unit : 0), 0), shares = list.reduce((n, c) => n + (typeof c.width === 'string' ? 0 : c.width), 0), room = w - gap * (list.length - 1) - fixed; return list.map((c) => (typeof c.width === 'string' ? parseFloat(c.width) * unit : room * c.width / (shares || 1))); };
      // An empty part, such as a missing portrait, gives its width to the others.
      for (;;) { const widths = split(); made = list.map((c, i) => build(c.child, widths[i], scope)); const empty = made.map((m) => !m); if (!empty.includes(true)) { list = list.map((c, i) => ({ ...c, w: widths[i] })); break; } list = list.filter((_, i) => !empty[i]); if (!list.length) return null; if (list.every((c) => typeof c.width === 'string')) list.at(-1).width = 1; }
      const h = Math.max(...made.map((m) => m.h)), parts = [], front = []; let x = 0;
      made.forEach((m, i) => { const y = node.align === 'middle' ? (h - m.h) / 2 : node.align === 'bottom' ? h - m.h : 0; (list[i].child.front ? front : parts).push(...at(m, x, y)); x += list[i].w + gap; });
      return { h, parts: [...parts, ...front] };
    }
    if (key === 'box') return node.turn ? turnedBox(node, w, scope) : boxPart(node, w, scope);
    if (key === 'flow') {
      if (!items.length) return null;
      const n = columnsFor(node, w, 6), scopes = items.map((values, i) => ({ ...scope, values: { ...top, ...values }, n: i + 1, ...(node.ink ? { ink: swatch(node.ink) } : {}) }));
      return setText(scopes.flatMap((own) => node.flow.map((child) => ({ node: child, scope: own }))), scope, w, { columns: n, starts: new Map(scopes.map((own) => [own, round(gapOf(7))])) });
    }
    if (key === 'each') {
      const shapes = Array.isArray(node.each) ? node.each : [node.each], scopes = items.map((values, i) => ({ ...scope, values: { ...top, ...values }, n: i + 1 })).filter((own) => !node.take || (node.take === 'first') === (own.n === 1)), gap = gapOf(node.gap ?? 11), gutter = node.gutter ?? live.gutter + 2;
      const parts = []; let y = 0, rest = scopes;
      if (node.first && scopes.length > 1) { const made = build(node.first, w, scopes[0]); if (made) { parts.push(...at(made, 0, 0)); y = made.h + gap * 1.2; rest = scopes.slice(1); } }
      // With an odd one out, the first entry can run across and the others share the columns below it.
      if (space?.lead && node.columns === 'auto' && !node.take && !node.first && rest.length > 2 && columnsFor(node, w, rest.length) > 1) { const made = build(shapes[0], w, rest[0]); if (made) { parts.push(...at(made, 0, 0)); y = made.h + gap; rest = rest.slice(1); } }
      const count = columnsFor(node, w, Math.max(1, rest.length)), cw = (w - gutter * (count - 1)) / count, made = rest.map((own, i) => build(shapes[i % shapes.length], cw, own)).filter(Boolean);
      // Neighbours end at the same depth: the shorter ones let their bubbles grow.
      const even = (from, size, target) => {
        const own = rest.slice(from, from + size), base = made.slice(from, from + size), sum = (list) => list.reduce((n, m) => n + m.h, gap * (size - 1)), set = (more) => own.map((o, i) => build(shapes[(from + i) % shapes.length], cw, { ...o, stretch: (o.stretch ?? 0) + more }));
        if (!space.even || target - sum(base) < 1 || made.length !== rest.length) return;
        let lo = 0, hi = (target - sum(base)) * 1.2, best = null;
        if (sum(set(hi)) - sum(base) < 1) return;
        for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2, tried = set(mid); if (sum(tried) <= target) { best = tried; lo = mid; } else hi = mid; }
        if (best) made.splice(from, size, ...best);
      };
      if (!made.length) return parts.length ? { h: y, parts } : null;
      const rule = node.rule ? (typeof node.rule === 'number' ? node.rule : 0.5) : 0, between = rule ? gap / 2 : gap, line = (x, top) => ({ t: 'box', rect: [x, top, x + cw, top + rule], fill: scope.ink ?? sheet.accent });
      if (node.order === 'down' && count > 1) {
        const columns = balance(made.map((m) => m.h), count, gap); let k = 0; const start = y, depths = columns.map((size, c) => { const from = columns.slice(0, c).reduce((a, b) => a + b, 0); return { from, size, h: made.slice(from, from + size).reduce((n, m) => n + m.h, gap * (size - 1)) }; }), deepest = Math.max(...depths.map((d) => d.h));
        if (whole) { ragged = Math.max(ragged, Math.min(1, 1.6 * (1 - Math.min(...depths.map((d) => d.h)) / deepest)), columns.length < count ? 1 : 0); for (const d of depths) even(d.from, d.size, deepest); }
        columns.forEach((size, c) => { let top = start; for (let i = 0; i < size; i++, k++) { if (i) { top += gap; if (rule) parts.push(line(c * (cw + gutter), top - gap / 2)); } parts.push(...at(made[k], c * (cw + gutter), top)); top += made[k].h; } y = Math.max(y, top); });
        return { h: y, parts };
      }
      if (count > 1 && made.length % count) ragged = Math.max(ragged, 1 - (made.length % count) / count);
      for (let i = 0; i < made.length; i += count) {
        if (whole && count > 1) for (let c = i; c < Math.min(made.length, i + count); c++) even(c, 1, Math.max(...made.slice(i, i + count).map((m) => m.h)));
        const rowItems = made.slice(i, i + count), h = Math.max(...rowItems.map((m) => m.h));
        if (i) { y += between; if (rule) { rowItems.forEach((_, c) => parts.push(line(c * (cw + gutter), y))); y += between; } }
        rowItems.forEach((m, c) => parts.push(...at(node.equal && m.grow ? { parts: m.parts.map((p, k) => (p.grow && !k ? { ...p, rect: [p.rect[0], p.rect[1], p.rect[2], p.rect[3] + h - m.h] } : p)) } : m, c * (cw + gutter), y)));
        y += h;
      }
      return { h: y, parts };
    }
    return null;
  };
  /** A piece of artwork at its printed size or a given width, with words over it. */
  const artPart = (node, w, scope) => {
    const piece = SECTION_ART[node.art], wide = Math.min(w, node.width ? (node.width <= 1 ? w * node.width : node.width * unit) : piece.width * unit), h = wide * piece.height / piece.width, x = node.align === 'right' ? w - wide : node.align === 'center' ? (w - wide) / 2 : 0;
    const pad = padOf(node.pad ?? 0).map((p) => p * wide), inner = node.with ? build(node.with, wide - pad[1] - pad[3], scope) : null, part = { t: 'art', art: node.art, rect: [x, 0, x + wide, h] };
    return { h, parts: [node.turn ? turnPart(part, node.turn, [x + wide / 2, h / 2]) : part, ...(inner ? at(inner, x + pad[3], pad[0]) : [])] };
  };
  /** A box set level, then turned about its middle. The space it takes is that of the turned box. */
  const turnedBox = ({ turn, ...node }, w, scope) => {
    const sin = Math.abs(Math.sin(turn * Math.PI / 180)), cos = Math.cos(turn * Math.PI / 180), share = typeof node.width === 'string' ? Math.min(1, parseFloat(node.width) / w) : node.width ?? 1;
    const level = { ...node, width: 1, align: undefined }, flat = boxPart(level, w * share, scope); if (!flat) return null;
    // A deep box leans less, so the lean never takes more than a tenth of its width.
    if (flat.h * sin > w * share * 0.1) { const less = Math.asin(w * share * 0.1 / flat.h) * 180 / Math.PI * 0.8; return less < 0.3 ? boxPart({ ...node }, w, scope) : turnedBox({ ...node, turn: Math.sign(turn) * less }, w, scope); }
    let bw = w * share, made = flat;
    for (let i = 0; i < 3; i++) { bw = (w * share - made.h * sin) / cos; made = boxPart(level, bw, scope); }
    const h = bw * sin + made.h * cos, x = node.align === 'right' ? w - w * share : node.align === 'center' ? (w - w * share) / 2 : 0;
    return { h, parts: made.parts.map((p) => moved(turnPart(p, turn, [bw / 2, made.h / 2]), x + (w * share - bw) / 2, (h - made.h) / 2)) };
  };
  const boxPart = (node, w, scope) => {
    const shape = node.shape ? BUBBLES[node.shape] : null, paint = node.fill ?? shape?.fill, pad = (shape && node.pad === undefined ? shape.inset : padOf(node.pad ?? 10)).map((p) => p * unit), stroke = node.stroke ?? shape?.line ?? 0, edge = stroke / 2;
    // Words on a solid colour are light, on a tint dark, whatever surrounds the box.
    const light = !paint || ['paper', 'mint', 'cream'].includes(paint) || (node.tint !== undefined && node.tint < 0.55), ink = node.ink ? swatch(node.ink) : !paint ? scope.ink : light ? undefined : '[Paper]', own = { ...scope, ink };
    let bw = Math.min(w, typeof node.width === 'string' && node.width !== 'fit' ? parseFloat(node.width) : (node.width === 'fit' ? 1 : node.width ?? 1) * w), inner = build(node.box, bw - pad[1] - pad[3], own); if (!inner) return null;
    if (node.width === 'fit' && inner.wide) { bw = Math.min(w, inner.wide + 1.5 + pad[1] + pad[3]); inner = build(node.box, bw - pad[1] - pad[3], own); }
    const x = node.align === 'right' ? w - bw : node.align === 'center' ? (w - bw) / 2 : 0, parts = [], colour = paint ? swatch(paint) : null, tint = node.tint !== undefined ? { tint: node.tint } : {};
    if (shape) {
      const h = Math.max(inner.h + pad[0] + pad[2], shape.size[1] * 0.94 * unit * Math.min(1, unit)) + (scope.stretch ?? 0) * (node.grow ?? 1), made = bubble(shape, bw - edge * 2, h - edge * 2), put = (p) => p && [p[0] + x + edge, p[1] + edge], line = stroke ? { stroke: { weight: stroke, swatch: scope.ink ?? shape.ink ?? sheet.accent } } : {};
      parts.push({ t: 'shape', points: made.body.map(put), ...(made.curve ? { curve: made.curve.map((c) => c.map(put)) } : {}), fill: colour, ...tint, ...line });
      if (made.tail) parts.push({ t: 'shape', points: made.tail.map(put), fill: stroke ? scope.ink ?? sheet.accent : colour, ...(stroke ? {} : tint) });
      return { h, parts: [...parts, ...at(inner, x + pad[3], pad[0] + (h - inner.h - pad[0] - pad[2]) / 2)] };
    }
    const h = inner.h + pad[0] + pad[2] + (node.grow ? (scope.stretch ?? 0) * node.grow : 0), tail = node.tail ? 9 : 0;
    if (paint || stroke) parts.push({ t: 'box', grow: true, rect: [x + edge, edge, x + bw - edge, h - edge], ...(colour ? { fill: colour, ...tint } : {}), ...(stroke ? { stroke: { weight: stroke, swatch: scope.ink ?? sheet.accent } } : {}), ...(node.radius ? { radius: Math.min(node.radius, h / 2, bw / 2) } : {}) });
    if (node.grid) {
      // The squared paper of the printed pages, drawn again for this size: whole squares, whatever the depth.
      const dash = node.grid === 'dashes', step = dash ? [34.9, 34.9] : [27.3, 22.5], line = { stroke: dash ? { weight: 0.5, swatch: '[Black]', tint: 0.45, dash: [8.8, 8.8] } : { weight: 0.75, swatch: '[Black]', tint: 0.1 } };
      const cut = (size, each) => { const n = Math.max(1, Math.min(48, Math.round(size / each))); return Array.from({ length: n }, (_, i) => (i + 0.5) * size / n); };
      for (const gx of cut(bw, step[0])) parts.push({ t: 'shape', open: true, points: [[x + gx, 0], [x + gx, h]], ...line });
      for (const gy of cut(h, step[1])) parts.push({ t: 'shape', open: true, points: [[x, gy], [x + bw, gy]], ...line });
    }
    if (node.art) parts.push({ t: 'art', art: node.art, rect: [x, 0, x + bw, h] });
    if (tail) { const tx = node.tail === 'right' ? x + bw - 26 : x + 14, tip = node.tail === 'right' ? tx + 14 : tx - 2, y = h - edge - (stroke ? stroke : 0.4); parts.push({ t: 'shape', points: [[tx, y], [tip, h + tail], [tx + 12, y]], fill: colour ?? '[Paper]', ...tint, ...(stroke ? { stroke: { weight: stroke, swatch: scope.ink ?? sheet.accent }, open: true } : {}) }); }
    if (node.line) {
      const weight = node.weight ?? 1, colour2 = scope.ink ?? sheet.accent, dot = node.dot ? 7 : 0, off = dot ? (dot - weight) / 2 : 0;
      parts.push(node.line === 'top' ? { t: 'box', rect: [x, off, x + bw, off + weight], fill: colour2 } : { t: 'box', grow: true, rect: [x + off, 0, x + off + weight, h], fill: colour2 });
      if (dot) parts.push({ t: 'box', rect: node.line === 'top' ? [x, 0, x + dot, dot] : [x, 2, x + dot, 2 + dot], fill: colour2, radius: dot / 2 });
    }
    parts.push(...at(inner, x + pad[3], pad[0]));
    return { h: h + tail, parts, grow: tail ? null : h };
  };
  const headOf = (own) => {
    const align = section.headingAlign ?? own, heading = T('{heading}', 'heading', align ? { align } : {}), aligned = align ? { align } : {};
    const title = look.band ? { box: { ...heading, ink: 'paper' }, fill: 'accent', pad: [7, 9] } : look.tab ? { box: { ...heading, ink: 'paper', size: 14 }, fill: 'accent', pad: [4, 9], width: 'fit' } : heading;
    return { stack: [T('{kicker}', 'kicker', aligned), title, T('{intro}', 'intro', aligned)], gap: 5 };
  };
  const inside = look.top || look.bottom ? { stack: [...(look.top ? [look.top] : []), code, ...(look.bottom ? [look.bottom] : [])], gap: look.tab ? 0.01 : 8 } : code;
  const made = build(look.wrap ? { box: inside, ...look.wrap } : inside, width, { values: top, stretch: space?.stretch ?? 0 }) ?? { h: 0, parts: [] };
  return { height: round(made.h), parts: made.parts, styles: stylesOf(styles), measures, ragged, cramped };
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

const lineCost = (made) => { const cpl = made.measures.length ? made.measures.reduce((a, b) => a + b, 0) / made.measures.length : 45; return Math.max(0, 30 - cpl) * 0.07 + Math.max(0, cpl - 80) * 0.035; };
/** The largest value in a range that still fits, to within a step. `test` returns the setting, or null when it is too deep. */
function largest(lo, hi, steps, test) {
  let best = test(hi); if (best) return best;
  best = null;
  for (let i = 0; i < steps; i++) { const mid = (lo + hi) / 2, made = test(mid); if (made) { best = made; lo = mid; } else hi = mid; }
  return best;
}
/**
 * Fill a space of a set depth. For each layout and each way of arranging its entries, the type and artwork
 * grow until the depth is used; then the air, and last the bubbles, take what is left. The arrangement
 * that fills best with comfortable lines wins, so one, two or five entries each find their own.
 */
function fillSpace(ctx, section, list, width, height) {
  const count = (section.content.items ?? []).filter((item) => Object.values(item).some(filled)).length, tries = [];
  const cost = (t) => t.index * 0.1 + lineCost(t) * (t.whole ? 0.45 : 1) + t.ragged * 0.6 + (t.fits ? 0 : 60 + t.height / height * 10) + Math.max(0, 0.985 - Math.min(1, t.height / height)) * 1.8 + Math.max(0, 1 - t.scale) * (t.whole ? 0.5 : 3) + Math.max(0, t.spread - 1) * 0.12 + t.stretch / height * 1.2;
  let least = Infinity;
  for (const [index, [layout, code]] of list.entries()) {
    if (index * 0.1 >= least) break;
    const whole = crafted(code), auto = JSON.stringify(code).includes('"columns":"auto"') && !section.columns, ways = [{ columns: 0 }];
    if (auto) for (let c = 1; c <= Math.min(4, count); c++) { ways.push({ columns: c }); if (whole && c > 1 && count > c && (count - 1) % c === 0) ways.push({ columns: c, lead: true }); }
    const seen = new Set();
    for (const way of ways) {
      const set = (scale, spread = 1, stretch = 0) => { const made = setSection(ctx, section, code, width, scale, spread, { ...way, stretch }); return { ...made, layout, code, index, whole, way, scale, spread, stretch, fits: made.height <= height + 0.01 && !made.cramped }; };
      let made;
      if (section.size) made = set(section.size);
      else { const bottom = smallest(code), low = set(round(bottom)); if (!low.fits) made = low; else made = largest(bottom, whole ? 2.2 : 1.6, 6, (v) => { const t = set(round(v)); return t.fits ? t : null; }) ?? low; }
      const same = `${round(made.height)}|${made.scale}`; if (seen.has(same)) continue; seen.add(same); // two ways that came to the same thing
      if (made.fits && cost({ ...made, height }) >= least) continue; // even filled to the edge it would not win
      if (made.fits && made.height < height * 0.995) {
        const wider = largest(1, whole ? 1.7 : 2.4, 6, (v) => { const t = set(made.scale, round(v)); return t.fits ? t : null; }); if (wider && wider.height > made.height) made = wider;
        if (whole && made.height < height * 0.995) { const taller = largest(0, 170, 8, (v) => { const t = set(made.scale, made.spread, round(v)); return t.fits ? t : null; }); if (taller && taller.height > made.height) made = taller; }
      }
      made.cost = cost(made); tries.push(made); if (made.fits) least = Math.min(least, made.cost);
    }
  }
  const best = tries.sort((a, b) => a.cost - b.cost)[0];
  if (!best.whole || !best.fits) return best;
  const level = setSection(ctx, section, best.code, width, best.scale, best.spread, { ...best.way, stretch: best.stretch, even: true });
  return level.height <= height + 0.01 ? { ...best, ...level } : best;
}

const solved = new WeakMap();
/**
 * Set a section in a space. ctx: {live, library, design, template, markdownit}. options: {height (most it may take), page (fill that height)}.
 * Returns {ok, height, need, parts, styles, layout, scale, problem?}. The same question is answered from a cache.
 */
export function solveSection(ctx, section, width, { height = Infinity, page = false } = {}) {
  const key = JSON.stringify([section, round(width), Number.isFinite(height) ? Math.round(height) : 0, page, ctx.design]);
  let cache = solved.get(ctx.live); if (!cache) { cache = new Map(); solved.set(ctx.live, cache); }
  if (cache.has(key)) return cache.get(key);
  const own = section.code ? readLayout(section.code) : null;
  if (own?.error) { const out = { ok: false, height: 40, need: 40, parts: [], styles: {}, layout: 'code', scale: 1, problem: own.error }; cache.set(key, out); return out; }
  const list = own ? [['code', own.code]] : (section.layout && section.layout !== 'auto' && SECTION_LAYOUTS[section.layout] ? [section.layout] : layoutsFor(section)).map((k) => [k, layoutCode(k)]);
  let best;
  if (page && Number.isFinite(height)) best = fillSpace(ctx, section, list, width, height);
  else {
    const sizes = section.size ? [section.size] : SIZES.story, tries = [];
    let least = Infinity;
    const attempt = (index, layout, code, scale) => {
      const made = setSection(ctx, section, code, width, scale, 1), fits = made.height <= height + 0.01 && !made.cramped, fill = Number.isFinite(height) ? made.height / height : 1;
      const cost = index * 0.14 + lineCost(made) + made.ragged * 0.5 + (fits ? 0 : 60 + fill * 10) + Math.abs(1 - Math.min(scale, 1)) * (crafted(code) ? 1 : 3) + Math.max(0, scale - 1.2) * 0.4;
      tries.push({ ...made, layout, code, scale, fits, cost });
      if (fits) least = Math.min(least, cost);
      return fits;
    };
    for (const [index, [layout, code]] of list.entries()) {
      if (index * 0.14 >= least) break; // no later layout can do better than one already found
      // What is too long at the smallest size is too long at every size.
      const low = smallest(code), own = sizes.length > 1 && low < 0.88 ? [...sizes, ...[0.8, 0.72, 0.66, 0.6].filter((v) => v > low + 0.02), round(low)] : sizes;
      if (own.length > 1 && !attempt(index, layout, code, own.at(-1))) continue;
      for (const scale of own.length > 1 ? own.slice(0, -1) : own) if (attempt(index, layout, code, scale)) break;
    }
    best = tries.sort((a, b) => a.cost - b.cost)[0];
  }
  const out = { ok: best.fits && best.parts.length > 0, height: best.height, need: best.height, parts: best.parts, styles: best.styles, layout: best.layout, scale: best.scale, ...(best.parts.length ? {} : { problem: 'This section is empty' }) };
  if (cache.size > 1500) cache.clear();
  cache.set(key, out);
  return out;
}

/**
 * The frames a solved section prints: a block with its text, rules and boxes, and its photos and artwork as
 * ordinary picture frames. Parts that lie over a picture go in a further block above it, so what is in front
 * on the page is in front in every file.
 */
export function sectionSlots(made, rect, id, section) {
  const [x, y] = rect, dot = ([a, b]) => [round(a + x), round(b + y)], box = (r) => [...dot(r), ...dot([r[2], r[3]])], layers = [[]], placed = [], counts = {};
  const bounds = (p) => (p.points ? [Math.min(...p.points.map((q) => q[0])), Math.min(...p.points.map((q) => q[1])), Math.max(...p.points.map((q) => q[0])), Math.max(...p.points.map((q) => q[1]))] : p.rect);
  for (const part of made.parts) {
    const picture = part.t === 'photo' || part.t === 'art', [l, t, r, b] = bounds(part);
    let level = picture ? 1 : 0; // drawings on even levels, pictures on odd ones
    for (const p of placed) if (p.level >= level && p.b[0] < r - 0.5 && p.b[2] > l + 0.5 && p.b[1] < b - 0.5 && p.b[3] > t + 0.5) level = p.picture === picture ? p.level : p.level + 1;
    placed.push({ level, picture, b: [l, t, r, b] });
    while (layers.length <= level) layers.push([]);
    layers[level].push(part);
  }
  const next = (name) => `${id}-${name}-${counts[name] = (counts[name] ?? 0) + 1}`, whole = box([0, 0, rect[2] - rect[0], rect[3] - rect[1]]);
  const drawing = (parts) => {
    const used = new Set(parts.flatMap((p) => (p.t === 'text' ? p.paras.map((q) => q.style) : [])));
    return { v: SECTION_VERSION, layout: made.layout, scale: made.scale, styles: Object.fromEntries(Object.entries(made.styles).filter(([k]) => used.has(k))), parts: parts.map(({ grow, ...part }) => (part.t === 'text' ? { t: 'text', rect: box(part.rect), columns: part.columns, text: part.text, paras: part.paras, spans: part.spans, ...(part.turn ? { turn: part.turn } : {}) }
      : { ...part, ...(part.rect ? { rect: box(part.rect) } : { points: part.points.map(dot), ...(part.curve ? { curve: part.curve.map((h) => h.map((p) => p && dot(p))) } : {}) }) })) };
  };
  const slots = [{ id, role: 'piece', rect: whole, text: String(section.content.heading ?? ''), drawn: { ...drawing(layers[0]), ...(made.ok ? {} : { over: round(Math.max(0, made.need - (rect[3] - rect[1]))), ...(made.problem ? { problem: made.problem } : {}) }) } }];
  layers.slice(1).forEach((parts, i) => {
    if (i % 2) { if (parts.length) slots.push({ id: next('over'), role: 'piece', rect: whole, sectionLayer: id, text: '', drawn: drawing(parts) }); return; }
    for (const part of parts) {
      const turn = part.turn ? { turn: round(part.turn) } : {}, w = part.rect[2] - part.rect[0], h = part.rect[3] - part.rect[1];
      if (part.t === 'art') {
        const piece = SECTION_ART[part.art], [pw, ph] = piece.pixels, cover = Math.max(w / pw, h / ph);
        // Torn paper keeps its printed size: a wider or deeper heading shows more of it.
        slots.push({ id: next('art'), role: 'photo', asset: piece.asset, assetRoot: 'library', sectionPhoto: id, sectionArt: part.art, size: { width: pw, height: ph }, ...(piece.crop ? { fit: 'cover', focus: { x: 0.5, y: 1 }, zoom: round(Math.min(8, Math.max(1, piece.width / pw / cover))) } : { fit: piece.cover ? 'cover' : 'contain' }), ...turn, rect: box(part.rect) });
        continue;
      }
      const own = PRINTED_PORTRAITS[part.path];
      slots.push({ id: next('photo'), role: 'photo', asset: part.path, assetRoot: own ? 'library' : 'issue', sectionPhoto: id, ...(own ? { size: { width: own.pixels[0], height: own.pixels[1] } } : {}), fit: 'cover', focus: section.focus?.[part.path] ?? { x: 0.5, y: 0.35 }, ...turn, rect: box(part.rect) });
    }
  });
  return slots;
}

/** What the engine needs from a frame drawn by this module; checked again before anything is built. */
export function checkDrawn(slot, width, height) {
  const { drawn } = slot, inside = (r) => Array.isArray(r) && r.length === 4 && r.every(Number.isFinite) && r[0] >= 0 && r[1] >= 0 && r[2] > r[0] && r[3] > r[1] && r[2] <= width && r[3] <= height;
  if (!drawn || drawn.v !== SECTION_VERSION || !Array.isArray(drawn.parts) || drawn.parts.length > SECTION_LIMITS.parts) throw new Error(`Section ${slot.id} has no valid drawing`);
  if (drawn.over !== undefined) throw new Error(`Section “${slot.text || slot.id}” does not fit its space${drawn.problem ? `: ${drawn.problem}` : ''}`);
  for (const part of drawn.parts) {
    const point = (p) => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite) && p[0] >= 0 && p[0] <= width && p[1] >= 0 && p[1] <= height;
    if (part.turn !== undefined && !Number.isFinite(part.turn)) throw new Error(`Section “${slot.text || slot.id}” has a frame without an angle`);
    if (part.t === 'shape' ? !(Array.isArray(part.points) && part.points.length >= (part.open ? 2 : 3) && part.points.length <= 24 && part.points.every(point) && (part.curve ?? []).every((h) => h.every((p) => p === null || point(p)))) : !inside(part.rect)) throw new Error(`Section “${slot.text || slot.id}” runs off the page`);
    if (part.t === 'text' && (typeof part.text !== 'string' || !part.text || part.paras.some((p) => !drawn.styles[p.style] && !['OTE Quote', 'OTE Code'].includes(p.style)))) throw new Error(`Section “${slot.text || slot.id}” has text without a style`);
  }
  return drawn;
}
