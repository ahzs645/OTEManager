// Compose pages from a description instead of a fixed drawing.
//
// A page is a `composer` record: its stories, and for each one the headline, byline, body and caption
// treatment plus a list of blocks (photos, photo groups, pull quotes) with a column, a span and an
// anchor. `composePage` turns that into an ordinary DesignCraft template: explicit frames, explicit
// body flows, nothing hidden. Because the record is kept on the template, a page can be set again
// after any edit: a longer headline, another photo, a new ad. Copy is never cut; photos give and take
// the space (within MAX_CROP), and a page whose copy still does not fit says by how much.
//
// The patterns follow the printed October 16, 2025 issue and the house recipes.
import { attachBlocks, contentBoxOf } from './reservations.js';
import { TIGHT_LINES } from './live-layout.js';
import { cropLoss } from './photo-fit.js';
import { sectionSlots, solveSection } from './sections.js';
import { bodyFontChars, fontChars, fontChoice } from './type-choices.js';

export const COMPOSER_VERSION = 1;
const SCALE = [0.7, 1.32], BLOCK_GAP = 9, TEXT_GAP = 5, STORY_GAP = 18, MIN_LINES = 3, COLUMN = 211;
const round = (v) => Math.round(v * 100) / 100;
const box4 = (r) => r.map(round);

export const BODY_LOOKS = [
  { key: 'house', label: 'House body 10/12', body: null },
  { key: 'print', label: 'October print: 9.7/11.6, indented', body: { size: 9.7, leading: 11.6, indent: 4.5, gap: 0 } },
  { key: 'print-compact', label: 'Compact 9.1/11, indented', body: { size: 9.1, leading: 11, indent: 4.5, gap: 0 } },
  { key: 'compact', label: 'Compact 9.5/11.5', body: { size: 9.5, leading: 11.5, gap: 3.5 } },
  { key: 'open', label: 'Open 10/13', body: { size: 10, leading: 13, gap: 4 } },
  { key: 'large', label: 'Large 10.5/12.6', body: { size: 10.5, leading: 12.6, gap: 4 } },
  { key: 'large-open', label: 'Large, open 10.5/14', body: { size: 10.5, leading: 14, gap: 5 } },
  { key: 'justified', label: 'Justified 10/12', body: { size: 10, leading: 12, gap: 4, align: 'leftJustified' } },
  { key: 'justified-indent', label: 'Justified, indented', body: { size: 9.7, leading: 11.6, indent: 9, gap: 0, align: 'leftJustified' } },
  { key: 'no-hyphens', label: 'No hyphens', body: { size: 10, leading: 12, gap: 4, hyphenate: false } },
];

const sans = (design) => (design ? 'Helvetica Neue' : 'Source Sans 3');
const ink = (design) => ({ 'ote-2025': 'OTE 2025 Ink Green', 'ote-2024': 'OTE 2024 Green' })[design] ?? 'OTE Green';
export const accentOf = ink;

export const BYLINE_LOOKS = [
  { key: 'house', label: 'House byline' }, { key: 'caps', label: 'BY NAME, bold capitals' }, { key: 'caps-green', label: 'BY NAME in green' },
  { key: 'plain', label: 'Name in bold' }, { key: 'italic', label: 'Serif italic' }, { key: 'words', label: '“Words by …”' },
];
/** A byline's style. A chosen font keeps the look's prefix, capitals and colour. */
export function bylineSlot(look, design, font) {
  const base = bylineLook(look, design), face = fontChoice(font);
  if (!face) return base;
  const size = face.family === 'Salted' || face.family === 'Caveat Brush' ? 13 : 10, own = base.style ?? { chars: { fill: ink(design) }, para: { hyphenate: false } };
  return { ...base, style: { ...own, fontFamily: face.family, fontStyle: face.face, size, leading: size + 2 } };
}
function bylineLook(look, design) {
  const caps = { fontFamily: sans(design), fontStyle: 'Bold', size: 9, leading: 11, chars: { capitalization: 'allCaps' }, para: { hyphenate: false } };
  if (look === 'caps') return { style: caps, bylinePrefix: 'By ' };
  if (look === 'caps-green') return { style: { ...caps, chars: { ...caps.chars, fill: ink(design) } }, bylinePrefix: 'By ' };
  if (look === 'plain') return { style: { ...caps, size: 10, leading: 12, chars: {} } };
  if (look === 'italic') return { style: { fontFamily: 'Source Serif 4', fontStyle: 'Italic', size: 10.5, leading: 13, chars: {}, para: { hyphenate: false } }, bylinePrefix: 'By ' };
  if (look === 'words') return { style: { ...caps, size: 9, chars: { fill: ink(design) } }, bylinePrefix: 'Words by ' };
  return {};
}
export const CAPTION_LOOKS = [
  { key: 'house', label: 'House italic' }, { key: 'print', label: 'October print: capitals credit, serif caption' }, { key: 'bold-credit', label: 'Bold green credit' },
  { key: 'small', label: 'Small roman' }, { key: 'centred', label: 'Centred' }, { key: 'right', label: 'Right aligned' }, { key: 'credit', label: 'Credit only' }, { key: 'none', label: 'No caption' },
];
export function captionSlots(look, design) {
  const para = { hyphenate: false }, serif = (extra) => ({ fontFamily: 'Source Serif 4', fontStyle: 'Regular', size: 8.5, leading: 10.5, chars: {}, para, ...extra });
  const house = design === 'ote-2024' ? { fontFamily: 'Helvetica Neue', fontStyle: 'Italic', size: 8, leading: 10 } : design ? { fontFamily: 'Helvetica Neue', fontStyle: 'Medium Italic', size: 8, leading: 11 } : { fontFamily: 'Source Sans 3', fontStyle: 'Regular', size: 8, leading: 10 };
  const base = { ...house, chars: {}, para }, bold = { ...base, fontFamily: sans(design), fontStyle: 'Bold' };
  if (look === 'none') return {};
  if (look === 'credit') return { credit: { style: base } };
  if (look === 'print') return { credit: { style: serif({ chars: { capitalization: 'allCaps' }, size: 7.8, leading: 10 }) }, caption: { style: serif() } };
  if (look === 'bold-credit') return { credit: { style: { ...bold, chars: { fill: ink(design) } } }, caption: { style: base } };
  if (look === 'small') return { credit: { style: serif({ size: 7.5, leading: 9 }) }, caption: { style: serif({ size: 7.5, leading: 9 }) } };
  if (look === 'centred' || look === 'right') { const align = { ...para, align: look === 'right' ? 'right' : 'center' }; return { credit: { style: { ...base, para: align } }, caption: { style: { ...base, para: align } } }; }
  return { caption: { style: base }, credit: { style: base } };
}
const CAPTION_ORDER = { print: ['credit', 'caption'], 'bold-credit': ['credit', 'caption'] };

export const photosOf = (article) => (article?.photos ?? []).map((photo, index) => ({ photo, index })).filter((p) => p.photo.path);
const aspectOf = (size) => (size?.width > 0 && size?.height > 0 ? size.width / size.height : 1.4);

/** Largest headline that sits well over a measure: one strong line for a short title, two for most. */
export function autoHeadline(live, template, title, width, { max = 42, lines = 2, chars } = {}) {
  const sizes = [66, 54, 46, 42, 38, 34, 32, 30, 28, 26, 24, 22, 20, 18].filter((s) => s <= max && s <= width / 8.5);
  for (const allowed of [lines, 3, 4]) for (const size of sizes) {
    if (allowed > 2 && size > 34) continue;
    const measured = live.measureText({ role: 'headline', fontSize: size, leading: headlineLeading(size), ...(chars ? { chars } : {}) }, title, template, width);
    if (measured.lines <= allowed) return { size, leading: headlineLeading(size), lines: measured.lines };
  }
  return { size: 18, leading: headlineLeading(18), lines: 4 };
}
export const headlineLeading = (size) => round(size * (size >= 40 ? 0.98 : 1.06));

/** The part of the content box a page's stories may use, and the bookings that still sit inside it. */
export function usableArea(content, blocks) {
  let [x, y, r, b] = content;
  const obstacles = [];
  for (const { rect } of blocks) {
    const [l, t, e, f] = rect;
    if (e <= x || l >= r || f <= y || t >= b) continue;
    const wide = Math.min(e, r) - Math.max(l, x), tall = Math.min(f, b) - Math.max(t, y);
    if (wide > 0.93 * (r - x)) { if (f >= b - 40) b = Math.min(b, t - BLOCK_GAP); else if (t <= y + 40) y = Math.max(y, f + BLOCK_GAP); else obstacles.push(rect); }
    else if (tall > 0.93 * (b - y)) { if (e >= r - 40) r = Math.min(r, l - 11); else if (l <= x + 40) x = Math.max(x, e + 11); else obstacles.push(rect); }
    else obstacles.push(rect);
  }
  return { box: [x, y, r, b], obstacles, usable: r - x > 90 && b - y > 90 };
}

function gridColumns(box, count, gutter) {
  const width = (box[2] - box[0] - gutter * (count - 1)) / count;
  return Array.from({ length: count }, (_, i) => ({ x0: box[0] + i * (width + gutter), x1: box[0] + i * (width + gutter) + width, spans: [[box[1], box[3]]] }));
}
const minus = (spans, top, bottom) => spans.flatMap(([a, b]) => (bottom <= a || top >= b ? [[a, b]] : [[a, top], [bottom, b]].filter(([m, n]) => n - m > 1)));

/** Columns that lose least to bookings: three unless an ad's edge suits two or four. */
export function bestColumns(box, obstacles, gutter, preferred) {
  const width = box[2] - box[0], natural = Math.max(1, Math.round(width / COLUMN));
  if (!obstacles.length) return preferred && preferred <= Math.floor(width / 110) ? preferred : natural;
  const options = [...new Set([preferred, natural, natural - 1, natural + 1].filter((n) => n >= 1 && n <= Math.max(1, Math.floor(width / 140))))];
  const free = (n) => gridColumns(box, n, gutter).reduce((sum, c) => { let spans = c.spans; for (const o of obstacles) if (Math.min(o[2], c.x1) - Math.max(o[0], c.x0) > 2) spans = minus(spans, o[1] - BLOCK_GAP, o[3] + BLOCK_GAP); return sum + spans.reduce((m, [a, b]) => m + b - a, 0) * (c.x1 - c.x0); }, 0) - Math.abs(n - natural) * 1500;
  return options.sort((a, b) => free(b) - free(a))[0] ?? natural;
}

/**
 * Lay one story out in a box for a given photo scale. Returns {slots, flows, ok}; body frames are in
 * reading order. Slot IDs number the story, so selections survive a new layout.
 */
function drawStory(ctx, box, obstacles, story, si, scale) {
  const { live, template, design, sizeOf } = ctx, gutter = live.gutter, { article, spec } = story, n = si + 1;
  const count = Math.max(1, spec.columns ? Math.min(spec.columns, Math.max(1, Math.floor((box[2] - box[0]) / 100))) : bestColumns(box, obstacles, gutter));
  const cols = gridColumns(box, count, gutter), slots = [], problems = [];
  for (const o of obstacles) for (const c of cols) if (Math.min(o[2], c.x1) - Math.max(o[0], c.x0) > 2) c.spans = minus(c.spans, o[1] - BLOCK_GAP, o[3] + BLOCK_GAP);
  const span = (col, width) => { const from = Math.max(0, Math.min(col ?? 0, count - 1)), to = Math.min(count, from + Math.max(1, width ?? 1)); return cols.slice(from, to); };
  const startOf = (list) => Math.max(...list.map((c) => c.spans[0]?.[0] ?? Infinity)), endOf = (list) => Math.min(...list.map((c) => c.spans.at(-1)?.[1] ?? -Infinity));
  const take = (list, top, bottom) => { for (const c of list) c.spans = minus(c.spans, top, bottom); };
  const add = (slot) => { slots.push({ ...slot, rect: box4(slot.rect), articleIndex: si }); };
  const head = spec.headline, bodySlot = bodyOf(spec);

  const measure = (slot, text, width) => live.measureText(slot, text, template, width);
  let headBottom = null;
  if (head && !story.continued) {
    const list = span(0, spec.headlineSpan ?? count), x = list[0].x0, right = list.at(-1).x1, top = startOf(list);
    const face = fontChars(head.font), chars = { ...face, ...(head.caps ? { capitalization: 'allCaps' } : {}), ...(head.fill ? { fill: head.fill } : {}), ...(head.tracking ? { tracking: head.tracking } : {}) };
    const size = head.size ?? autoHeadline(live, template, article.title, right - x, { max: head.max ?? ctx.headlineMax * (fontChoice(head.font)?.scale > 1 ? 1.15 : 1), lines: head.lines ?? 2, ...(head.font ? { chars: face } : {}) }).size, leading = head.leading ?? headlineLeading(size);
    const para = { hyphenate: false, ...(head.align ? { align: head.align } : {}) };
    const slot = { id: `headline-${n}`, role: 'headline', fontSize: size, leading, para, ...(Object.keys(chars).length ? { chars } : {}), ...(head.emphasis ? { emphasis: head.emphasis } : {}) };
    const { height } = measure(slot, article.title, right - x);
    headBottom = top + height;
    add({ ...slot, rect: [x, top, right, headBottom] });
    take(list, top - 1, headBottom + TEXT_GAP);
  }
  if (spec.byline?.place !== 'none' && !story.continued) {
    const look = bylineSlot(spec.byline?.look, design, spec.byline?.font), slot = { id: `byline-${n}`, role: 'byline', ...look }, text = (look.bylinePrefix ?? '') + (article.author || 'Author not provided');
    const list = spec.byline?.place === 'column' ? span(0, 1) : span(0, spec.headlineSpan ?? count), x = list[0].x0, right = list.at(-1).x1, top = startOf(list);
    const { height } = measure(slot, text, right - x);
    if (spec.headline?.align === 'center' && spec.byline?.place !== 'column') { slot.style = slot.style ? { ...slot.style, para: { ...slot.style.para, align: 'center' } } : { ...houseByline(ctx), para: { align: 'center', hyphenate: false } }; }
    add({ ...slot, rect: [x, top, right, top + height] });
    take(list, top - 1, top + height + (spec.byline?.place === 'column' ? 7 : TEXT_GAP));
  }

  // Photos and other blocks. Tops first, then bottoms: each takes the columns it spans.
  const photos = photosOf(article), looks = (block) => captionSlots(block.caption ?? spec.caption ?? 'house', design);
  const captionFrames = (photoIndexes, x, width, top, block, key) => {
    const frames = []; let y = top;
    const look = looks(block), parts = CAPTION_ORDER[block.caption ?? spec.caption] ?? ['caption', 'credit'];
    for (const index of photoIndexes) for (const part of parts) {
      const record = photos[index]?.photo, text = part === 'credit' ? record?.credit : record?.captionText ?? record?.caption;
      if (!look[part] || !String(text ?? '').trim()) continue;
      if (part === 'credit' && frames.some((f) => f.text === text)) continue; // one shared credit
      const slot = { id: `${part}-${n}-${index + 1}${key ?? ''}`, role: 'caption', captionPart: part, photoIndex: photos[index].index, photoSlotId: `photo-${n}-${index + 1}`, ...look[part] };
      const { height } = measure(slot, String(text), width);
      frames.push({ ...slot, text, rect: [x, y, x + width, y + height] });
      y += height + 1;
    }
    return { frames, height: y - top };
  };
  const drawPhoto = (index, rect, block) => {
    const style = { ...(block.photos ? block.styles?.[index] : block) };
    add({
      id: `photo-${n}-${index + 1}`, role: 'photo', photoIndex: photos[index].index, rect,
      ...(style.fit === 'contain' ? { fit: 'contain' } : {}), ...(style.focus ? { focus: style.focus } : {}), ...(style.zoom ? { zoom: style.zoom } : {}),
      ...(style.stroke ? { stroke: style.stroke } : {}),
    });
  };
  const natural = (index) => aspectOf(sizeOf(photos[index]?.photo));
  const heightFor = (index, width, block) => {
    const own = block.styles?.[index] ?? block;
    if (own.aspect) return width / own.aspect * (own.locked ? 1 : scale);
    return width / natural(index) * (own.fit === 'contain' ? Math.min(1, scale) : scale);
  };
  const place = (list, height, block, draw) => {
    const top0 = startOf(list), end0 = endOf(list), room = end0 - top0, x = list[0].x0, right = list.at(-1).x1;
    if (!Number.isFinite(room) || height > room + 0.5) { problems.push('No room for a photo'); return false; }
    const top = block.at === 'top' ? top0 : block.at === 'middle' ? top0 + Math.max(0, (room - height) * (block.y ?? 0.45)) : end0 - height;
    draw(x, top, right);
    // Text runs up to a top block's edge and starts again below; a wrap-free, frame-only layout.
    take(list, block.at === 'top' ? top - 1 : top - BLOCK_GAP, block.at === 'bottom' || !block.at ? end0 + 1 : top + height + BLOCK_GAP - 1);
    return true;
  };
  const blocks = (spec.blocks ?? []).filter((b) => (b.kind === 'section' ? b.section : b.kind === 'quote' ? b.text?.trim() : (b.photos ?? [b.photo]).every((i) => photos[i])));
  for (const at of ['top', 'bottom', 'middle']) for (const [bi, block] of blocks.entries()) {
    if ((block.at ?? 'bottom') !== at) continue;
    if (block.kind === 'section') {
      // A section sets itself at the width of its columns; the story runs round whatever depth it takes.
      const list = span(block.col, block.span), x0 = list[0].x0, wide = list.at(-1).x1 - x0, room = endOf(list) - startOf(list);
      if (!(room > 30)) { problems.push('No room for a section'); continue; }
      let made = solveSection({ live, library: ctx.library, design, template, markdownit: live.markdownit }, block.section, wide, { height: room }), height = Math.min(room, made.height);
      // A set share of the column, or the depth the story leaves, is filled; words that need more still get it.
      const share = typeof block.section.depth === 'number' ? block.section.depth * (box[3] - box[1]) : block.section.depth === 'words' ? 0 : height * (story.fill ?? 0), depth = Math.min(room, share);
      if (made.ok && depth > 40) { const full = solveSection({ live, library: ctx.library, design, template, markdownit: live.markdownit }, block.section, wide, { height: depth, page: true }); if (full.ok) { made = full; height = Math.min(depth, full.height); } }
      if (!made.ok) problems.push('A section does not fit');
      place(list, height, block, (x, top, right) => { for (const slot of sectionSlots(made, [x, top, right, top + height], `section-${n}-${bi + 1}`, block.section)) slots.push(slot); });
    } else if (block.kind === 'quote') {
      const list = span(block.col, block.span), width = list.at(-1).x1 - list[0].x0, slot = quoteSlot(block, design, `quote-${n}-${bi + 1}`), inset = 6;
      const { height } = measure(slot, block.text, width - inset * 2);
      place(list, height + inset * 2, block, (x, top, right) => add({ ...slot, text: block.text, rect: [x + inset, top + inset, right - inset, top + inset + height] }));
    } else if (block.kind === 'row') {
      const list = span(block.col ?? 0, block.span ?? count), x0 = list[0].x0, width = list.at(-1).x1 - x0, gap = block.gap ?? gutter;
      const each = block.photos.map(natural), total = each.reduce((a, b) => a + b, 0), inner = width - gap * (each.length - 1);
      const equal = block.align === 'columns', widths = each.map((a) => (equal ? inner / each.length : inner * a / total));
      const heights = block.photos.map((index, i) => (equal && block.ragged ? heightFor(index, widths[i], block) : equal ? Math.min(...block.photos.map((k, j) => widths[j] / each[j])) * scale : inner / total * scale));
      let x = 0;
      const placed = block.photos.map((index, i) => { const left = x; x += widths[i] + gap; return { index, left, width: widths[i], height: heights[i] }; });
      const tall = Math.max(...heights), shared = block.shared ? captionFrames(block.photos, 0, width, 0, block) : null;
      const captions = shared ? [] : placed.map((p) => captionFrames([p.index], p.left, p.width, 0, block));
      const height = shared ? tall + 3 + shared.height : Math.max(...placed.map((p, i) => p.height + (captions[i].height ? 3 + captions[i].height : 0)));
      place(list, height, block, (x1, top) => {
        for (const p of placed) drawPhoto(p.index, [x1 + p.left, top, x1 + p.left + p.width, top + p.height], block);
        for (const [i, p] of placed.entries()) for (const f of captions[i]?.frames ?? []) add(shift(f, x1, top + p.height + 3));
        for (const f of shared?.frames ?? []) add(shift(f, x1, top + tall + 3));
      });
    } else if (block.kind === 'stagger') {
      const list = cols, x0 = cols[0].x0, width = cols.at(-1).x1 - x0, [a, b] = block.photos, mirror = block.mirror;
      const wa = width * 0.53, wb = width * 0.575, ha = heightFor(a, wa, block), hb = heightFor(b, wb, block), notch = width - wa - 12;
      const text = captionFrames([a, b], 0, notch, 0, block), height = ha + 6 + hb;
      place(list, height, block, (x, top) => {
        drawPhoto(a, mirror ? [x + width - wa, top, x + width, top + ha] : [x, top, x + wa, top + ha], block);
        drawPhoto(b, mirror ? [x, top + ha + 6, x + wb, top + height] : [x + width - wb, top + ha + 6, x + width, top + height], block);
        const y = top + Math.max(0, ha - text.height - 2);
        for (const f of text.frames) add(shift(f, mirror ? x : x + wa + 12, y));
      });
    } else {
      const list = span(block.col, block.span), full = list.at(-1).x1 - list[0].x0, width = full * Math.min(1, block.width ?? 1);
      const h = Math.min(heightFor(block.photo, width, block), (endOf(list) - startOf(list)) * (block.max ?? 0.8)), text = captionFrames([block.photo], 0, width, 0, block);
      if (h < 40) { problems.push('No room for a photo'); continue; }
      place(list, h + (text.height ? 3 + text.height : 0), block, (x, top) => {
        drawPhoto(block.photo, [x, top, x + width, top + h], block);
        for (const f of text.frames) add(shift(f, x, top + h + 3));
      });
    }
  }

  // Body: neighbouring columns with the same depth share a frame; everything else is its own link.
  const leading = bodySlot.leading ?? 12, flows = [], usable = cols.map((c) => c.spans.filter(([a, b]) => b - a >= MIN_LINES * leading));
  for (let i = 0; i < cols.length; i++) {
    let j = i;
    if (usable[i].length === 1) while (j + 1 < cols.length && usable[j + 1].length === 1 && Math.abs(usable[j + 1][0][0] - usable[i][0][0]) < 0.6 && Math.abs(usable[j + 1][0][1] - usable[i][0][1]) < 0.6) j++;
    for (const [top, bottom] of usable[i]) {
      const id = `body-${n}${flows.length ? '-' + (flows.length + 1) : ''}`;
      flows.push(id);
      add({ id, role: 'body', ...bodySlot, columns: j - i + 1, rect: [cols[i].x0, top, cols[j].x1, bottom] });
    }
    i = j;
  }
  if (!flows.length) problems.push('No room for the text');
  return { slots, flows, columns: count, problems };
}
const shift = (frame, x, y) => { const { text, ...slot } = frame; return { ...slot, rect: [frame.rect[0] + x, frame.rect[1] + y, frame.rect[2] + x, frame.rect[3] + y] }; };
const houseByline = (ctx) => { const def = ctx.library.designs?.[ctx.design]?.styles?.['OTE Byline']; return def ? { ...def } : { fontFamily: 'Source Sans 3', fontStyle: 'Semibold', size: 9, leading: 11 }; };
export function bodyOf(spec) {
  const b = spec.body;
  if (!b) return {};
  const chars = bodyFontChars(b.font);
  return { fontSize: b.size ?? 10, leading: b.leading ?? 12, ...(b.font ? { chars } : {}), para: { spaceAfter: b.gap ?? 4, hyphenate: b.hyphenate !== false, ...(b.indent ? { firstLineIndent: b.indent } : {}), ...(b.align ? { align: b.align } : {}) } };
}
function quoteSlot(block, design, id) {
  const look = block.look ?? 'serif', size = block.size ?? 17, fill = block.fill ?? ink(design);
  const own = fontChoice(block.font);
  const style = own ? { fontFamily: own.family, fontStyle: own.face, size: round(size * (own.scale ?? 1)), leading: round(size * (own.scale ?? 1) * 1.18) } : look === 'hand' && design ? { fontFamily: 'Salted', fontStyle: 'Regular', size: size + 3, leading: round((size + 3) * 1.1) }
    : look === 'headline' && design ? { fontFamily: 'Decalotype', fontStyle: 'Black', size, leading: round(size * 1.15) }
      : look === 'sans' ? { fontFamily: sans(design), fontStyle: design ? 'Medium Italic' : 'Bold', size: size - 1.5, leading: round(size * 1.3) }
        : { fontFamily: 'Source Serif 4', fontStyle: 'Italic', size, leading: round(size * 1.25) };
  return { id, role: 'text', style: { ...style, chars: { fill }, para: { align: block.align ?? 'center', hyphenate: false } } };
}

/** Fixed parts of the design's pages: datelines and folios, from its own recipes. */
function furniture(library, design) {
  const source = library.templates.find((t) => t.kind === 'story' && !t.source && (t.design ?? null) === design && t.storyCount === 1);
  return structuredClone((source?.slots ?? []).filter((s) => s.role === 'text' || s.role === 'folio'));
}

/** Scale the photos so the copy fills its frames. Returns the best drawing with its measured fit. */
function solveStory(ctx, box, obstacles, story, si, { range = SCALE } = {}) {
  let evaluations = 0;
  const at = (scale) => {
    evaluations++;
    const drawn = drawStory(ctx, box, obstacles, story, si, scale);
    const slots = drawn.slots.map((s) => ({ ...s, articleIndex: 0 }));
    const { story: fit } = ctx.live.layoutPage({ template: { ...ctx.template, storyCount: 1, slots, bodyFlows: { 0: drawn.flows } }, articles: [story.article], pageNumber: ctx.pageNumber, starts: story.start ? { [story.article.id]: story.start } : {}, sizeOf: ctx.sizeOf, paint: false });
    const f = fit[story.article.id] ?? { overset: Infinity, freeLines: 0, capacity: 0, lines: 0, end: { p: 0 } };
    // The engine weighs whole paragraphs when it breaks lines and this setting does not. In narrow columns
    // the two drift further apart, so four or more columns keep one more line in hand.
    return { ...drawn, scale, fit: f, fits: !drawn.problems.length && f.overset === 0 && f.freeLines >= Math.min(ctx.reserve + (drawn.columns > 3 ? 1 : 0), Math.ceil(f.capacity / 40)) };
  };
  const grow = (solved) => {
    // What the story leaves goes to its sections, unless their depth is set. A story that runs over takes some back.
    if (story.more || !(story.spec.blocks ?? []).some((b) => b.kind === 'section' && b.section && b.section.depth === undefined)) return { ...solved, evaluations };
    if (!solved.fits) {
      const sized = story; let kept = null;
      for (let share = 0.9; share > 0.45 && !kept; share -= 0.1) { story = { ...sized, fill: share }; const trial = at(solved.scale); if (trial.fits) kept = trial; }
      story = sized; return { ...(kept ?? solved), evaluations };
    }
    if (solved.fit.freeLines < 4) return { ...solved, evaluations };
    let kept = solved, low = 1, high = 1 + Math.min(4, solved.fit.freeLines / 12);
    const sized = story;
    for (let i = 0; i < 6 && high - low > 0.02; i++) { const mid = i ? (low + high) / 2 : high; story = { ...sized, fill: mid }; const trial = at(solved.scale); if (trial.fits) { kept = trial; low = mid; if (!i) break; } else high = mid; }
    story = sized;
    return { ...kept, evaluations };
  };
  const flexible = (story.spec.blocks ?? []).some((b) => !['quote', 'section'].includes(b.kind) && !b.locked);
  if (!flexible || story.more) { return grow(at(story.scale ?? 1)); }
  let [lo, hi] = range;
  let best = at(hi);
  if (best.fits) return grow(best);
  const low = at(lo);
  if (!low.fits) return grow(low);
  best = low;
  for (let i = 0; i < 7 && hi - lo > 0.008; i++) {
    const mid = (lo + hi) / 2, trial = at(mid);
    if (trial.fits) { best = trial; lo = mid; if (trial.fit.freeLines <= ctx.reserve) break; } else hi = mid;
  }
  return grow(best);
}

/**
 * Compose a page. options: {live, library, design, pageNumber, blocks (bookings), sharedFields, sizeOf,
 *   stories: [{article, spec, start?, continued?, more?}], arrangement, name, pattern}
 * `continued`: the story began on an earlier page. `more`: it goes on to another, so copy may run over.
 * Returns {template, articleIds, fits, stories: [{overset, freeLines, end, ...}], problems}.
 */
export function composePage(options) {
  const { live, library, design = null, pageNumber = 2, blocks = [], sharedFields = {}, sizeOf = () => null, stories } = options;
  const base = { id: '', name: '', kind: 'story', storyCount: stories.length, photoCount: 0, ...(design ? { design, art: 'interior' } : {}), slots: [] };
  const content = contentBoxOf(base, library), { box, obstacles, usable } = usableArea(content, blocks);
  const ctx = { live, library, design, template: base, pageNumber, sizeOf, headlineMax: stories.length > 1 ? 28 : 34, reserve: options.reserve ?? TIGHT_LINES };
  if (!usable) return { template: null, fits: false, stories: [], problems: ['No usable story area remains'] };
  let solved;
  const gap = STORY_GAP, inside = (b) => obstacles.filter((o) => o[0] < b[2] && o[2] > b[0] && o[1] < b[3] && o[3] > b[1]);
  const arrangement = stories.length === 1 ? 'single' : options.arrangement ?? 'stack';
  // The first story of a stack takes the least depth that holds it; the last takes the rest.
  const stack = (area, list, offset) => {
    if (list.length === 1) return [solveStory(ctx, area, inside(area), list[0], offset)];
    let fallback = null;
    for (const scale of [1.05, 0.9, 0.78, 0.7]) {
      let lo = 100, hi = area[3] - area[1] - 90 * (list.length - 1), found = null;
      const attempt = (h) => { const b = [area[0], area[1], area[2], area[1] + h]; return solveStory(ctx, b, inside(b), { ...list[0], scale }, offset, { range: [scale, scale + 0.001] }); };
      const full = attempt(hi);
      if (!full.fits) { fallback ??= [full, ...stack([area[0], area[1] + hi + gap, area[2], area[3]], list.slice(1), offset + 1)]; continue; }
      for (let i = 0; i < 8 && hi - lo > 3; i++) { const mid = (lo + hi) / 2, trial = attempt(mid); if (trial.fits) { hi = mid; found = trial; } else lo = mid; }
      const rest = stack([area[0], area[1] + hi + gap, area[2], area[3]], list.slice(1), offset + 1), result = [found ?? full, ...rest];
      if (rest.every((r) => r.fits)) return result;
      fallback = result;
    }
    return fallback;
  };
  if (arrangement === 'single' || arrangement === 'stack') solved = stack(box, stories, 0);
  else {
    const count = 3, cols = gridColumns(box, count, live.gutter), left = arrangement === 'two-one' ? 2 : 1;
    if (arrangement === 'lead-pair' && stories.length === 3) {
      let result = null;
      for (const scale of [1, 0.85, 0.72]) {
        let lo = 140, hi = box[3] - box[1] - 160, lead = null;
        const attempt = (h) => { const b = [box[0], box[1], box[2], box[1] + h]; return solveStory(ctx, b, inside(b), stories[0], 0, { range: [scale, scale + 0.001] }); };
        for (let i = 0; i < 8; i++) { const mid = (lo + hi) / 2, trial = attempt(mid); if (trial.fits) { hi = mid; lead = trial; } else lo = mid; }
        const y = box[1] + hi + gap, half = (box[2] - box[0] - gap) / 2, a = [box[0], y, box[0] + half, box[3]], b = [box[2] - half, y, box[2], box[3]];
        result = [lead ?? attempt(hi), solveStory(ctx, a, inside(a), stories[1], 1), solveStory(ctx, b, inside(b), stories[2], 2)];
        if (result.every((r) => r.fits)) break;
      }
      solved = result;
    } else {
      const parts = stories.length === 3 ? [[0, 0], [1, 1], [2, 2]] : arrangement === 'halves' ? null : [[0, left - 1], [left, count - 1]];
      const halves = [[box[0], box[1], box[0] + (box[2] - box[0] - gap) / 2, box[3]], [box[2] - (box[2] - box[0] - gap) / 2, box[1], box[2], box[3]]];
      solved = stories.map((story, i) => { const b = parts ? [cols[parts[i][0]].x0, box[1], cols[parts[i][1]].x1, box[3]] : halves[i]; return solveStory(ctx, b, inside(b), story, i); });
    }
  }
  const slots = solved.flatMap((s) => s.slots), template = {
    ...base, id: `${design ?? 'classic'}-live-${options.pattern ?? 'page'}`, name: options.name ?? 'Live page', photoCount: slots.filter((s) => s.role === 'photo' && !s.asset).length,
    slots: [...slots, ...furniture(library, design)],
    composer: {
      version: COMPOSER_VERSION, pattern: options.pattern ?? 'custom', ...(stories.length > 1 ? { arrangement } : {}),
      stories: stories.map((s) => ({ ...structuredClone(s.spec), ...(s.continued ? { continued: true } : {}) })),
    },
  };
  // A pull quote is fixed text, not an article frame.
  for (const slot of template.slots) if (slot.role === 'text' && slot.id.startsWith('quote-')) delete slot.articleIndex;
  template.bodyFlows = Object.fromEntries(solved.map((s, i) => [i, s.flows]));
  attachBlocks(template, blocks, sharedFields, library);
  return {
    template, articleIds: stories.map((s) => s.article.id), fits: solved.every((s, i) => s.fits || (stories[i].more && !s.problems.length)),
    stories: solved.map((s) => ({ ...s.fit, scale: s.scale, columns: s.columns, problems: s.problems })), problems: solved.flatMap((s) => s.problems),
    evaluations: solved.reduce((n, s) => n + s.evaluations, 0),
  };
}

/** How each photo on a composed page is treated: crop share and print resolution. */
export function photoOutcome(template, articles, sizeOf) {
  return template.slots.filter((s) => s.role === 'photo' && !s.asset).map((slot) => {
    const photo = articles[slot.articleIndex ?? 0]?.photos?.[slot.photoIndex ?? 0], size = sizeOf(photo);
    if (!size) return null;
    const w = slot.rect[2] - slot.rect[0], h = slot.rect[3] - slot.rect[1], aspect = size.width / size.height;
    return { slotId: slot.id, photoId: photo.id, crop: slot.fit === 'contain' ? 0 : round(cropLoss(aspect, w / h)), ppi: Math.round(72 / Math.max(w / size.width, h / size.height) / (slot.zoom ?? 1)), area: w * h };
  }).filter(Boolean);
}

// ---- pages of sections -----------------------------------------------------------------------------

export const SECTION_PAGES = {
  1: [{ key: 'stack', name: 'The whole page' }],
  2: [{ key: 'stack', name: 'One above the other' }, { key: 'halves', name: 'Side by side' }, { key: 'two-one', name: 'Two columns and one' }, { key: 'one-two', name: 'One column and two' }],
  3: [{ key: 'stack', name: 'Down the page' }, { key: 'halves', name: 'Two columns' }, { key: 'two-one', name: 'Two columns and one' }, { key: 'one-two', name: 'One column and two' }, { key: 'lead', name: 'The first across, the rest below' }, { key: 'thirds', name: 'Three columns' }],
};
export const sectionPagesFor = (n) => SECTION_PAGES[Math.min(3, Math.max(1, n))];
/** The largest clear rectangle beside, above or below the bookings. */
function clearArea(box, obstacles) {
  if (!obstacles.length) return box;
  const [x, y, r, b] = box, g = BLOCK_GAP + 2, options = [[x, y, r, Math.min(...obstacles.map((o) => o[1])) - g], [x, Math.max(...obstacles.map((o) => o[3])) + g, r, b], [x, y, Math.min(...obstacles.map((o) => o[0])) - g, b], [Math.max(...obstacles.map((o) => o[2])) + g, y, r, b]].filter((o) => o[2] - o[0] > 90 && o[3] - o[1] > 90);
  return options.sort((m, n) => (n[2] - n[0]) * (n[3] - n[1]) - (m[2] - m[0]) * (m[3] - m[1]))[0] ?? box;
}

/**
 * A page made only of sections. Each takes the depth its words need at its width; what is left is
 * shared out as larger type and more air. Returns {template, fits, sections: [{ok, need, height, layout}]}.
 */
export function composeSections({ live, library, design = null, pageNumber = 2, blocks = [], sharedFields = {}, sections, arrangement = 'stack', name }) {
  const base = { id: `${design ?? 'classic'}-live-sections`, name: name ?? (sections.length === 1 ? sections[0].content.heading || 'Section' : `${sections.length} sections`), kind: 'custom', storyCount: 0, photoCount: 0, ...(design ? { design, art: 'interior' } : {}), slots: [], bodyFlows: {} };
  const area = usableArea(contentBoxOf(base, library), blocks), ctx = { live, library, design, template: base, markdownit: live.markdownit };
  if (!area.usable) return { template: null, fits: false, sections: [] };
  const box = clearArea(area.box, area.obstacles), [x, , r, b] = box, y = box[1] + 6, wide = r - x, results = [], slots = [], gap = STORY_GAP;
  const down = (list, x0, x1, top, bottom) => {
    if (!list.length) return;
    const width = x1 - x0, room = bottom - top - gap * (list.length - 1), held = (i) => typeof sections[i].depth === 'number', fixed = list.reduce((n, i) => n + (held(i) ? sections[i].depth * (bottom - top) : 0), 0), needs = list.map((i) => (held(i) ? 0 : solveSection(ctx, sections[i], width, { height: room }).height)), total = needs.reduce((m, n) => m + n, 0) || 1;
    let at = top, spare = 0;
    list.forEach((i, k) => {
      const set = sections[i].depth, share = typeof set === 'number' ? Math.min(bottom - at, Math.max(30, set * (bottom - top))) : Math.max(30, (room - fixed) * needs[k] / total + spare), made = solveSection(ctx, sections[i], width, { height: share, page: true }), height = Math.min(share, made.height);
      if (typeof set !== 'number') spare = share - height;
      results[i] = { ...made, height };
      slots.push(...sectionSlots(made, [x0, at, x1, at + height], `section-${i + 1}`, sections[i]));
      at += height + gap;
    });
  };
  const all = sections.map((_, i) => i), third = (wide - gap * 2) / 3;
  const columns = { halves: [[x, x + (wide - gap) / 2], [x + (wide + gap) / 2, r]], 'two-one': [[x, x + third * 2 + gap], [r - third, r]], 'one-two': [[x, x + third], [x + third + gap, r]], thirds: [0, 1, 2].map((i) => [x + i * (third + gap), x + i * (third + gap) + third]) }[arrangement];
  if (arrangement === 'lead' && sections.length > 2) {
    const lead = solveSection(ctx, sections[0], wide, { height: (b - y) * 0.55 }), foot = y + Math.min(lead.height, (b - y) * 0.55), cut = 1 + Math.ceil((sections.length - 1) / 2);
    down([0], x, r, y, foot + 1); down(all.slice(1, cut), x, x + (wide - gap) / 2, foot + gap, b); down(all.slice(cut), x + (wide + gap) / 2, r, foot + gap, b);
  } else if (columns && sections.length > 1) {
    // Sections keep their order and go to the column with the most room left.
    const lists = columns.map(() => []), depth = columns.map(() => 0);
    for (const i of all) { const c = i < columns.length ? i : depth.indexOf(Math.min(...depth)); lists[c].push(i); depth[c] += solveSection(ctx, sections[i], columns[c][1] - columns[c][0], { height: b - y }).height; }
    lists.forEach((list, c) => down(list, columns[c][0], columns[c][1], y, b));
  } else down(all, x, r, y, b);
  const template = { ...base, slots: [...slots, ...furniture(library, design)], sections: { arrangement, list: structuredClone(sections) } };
  attachBlocks(template, blocks, sharedFields, library);
  return { template, fits: results.every((s) => s.ok), sections: results };
}
