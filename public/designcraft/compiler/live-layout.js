// Set a whole page with Pretext, instantly and without the DOM.
//
// Every text frame is flowed line by line through its columns, around ads and text wraps and on to
// the next linked frame, using the engine's own placement rules: the first baseline sits one
// typographic ascent below the frame's top, later ones a leading apart, and a line fits while its
// baseline is inside the frame. What Pretext cannot reproduce exactly is where the engine chooses to
// break a paragraph (it weighs whole paragraphs), so counts can differ by a line or two in a page.
// `TIGHT_LINES` is that margin; only the DesignCraft engine decides final fit.
//
// The module is plain computation: give it Pretext's rich-inline functions, a markdown-it factory and
// a hyphenator, and it runs in a page, a worker or a test.
import { composeSource, utf8Length } from './markdown-story.js';
import { resolveCover, resolveFields } from './cover-fields.js';
import { emphasisRanges } from './emphasis.js';
import { structuredContent } from './structured-content.js';
import { closePhotoText } from './photo-caption.js';
import { faceOf, mixWhite, namedType, pageStyles, slotType, swatchColour } from './live-type.js';
import { PRINT_PPI, cropLoss } from './photo-fit.js';

export const TIGHT_LINES = 2;
const EPS = 0.01, SOFT = /\u00ad/g;

export function createLiveLayout({ pretext, markdownit, hyphenate = (t) => t, library }) {
  const { prepareRichInline, layoutNextRichInlineLineRange, materializeRichInlineLineRange } = pretext;
  const gutter = library.page.gutter ?? 12;
  const prepared = new Map(), stories = new Map(), sheets = new Map();

  function sheetFor(template) {
    const key = [template.design ?? '', template.kind === 'cover', Boolean(template.source || template.sourceCover), JSON.stringify(template.articleParagraphStyles ?? 0)].join('|');
    if (!sheets.has(key)) sheets.set(key, pageStyles(template, library));
    return sheets.get(key);
  }

  /** One paragraph ready to break: runs [{text, chars?, face?}] in a type. */
  function prepareParagraph(runs, type) {
    const key = JSON.stringify([runs, type]);
    let p = prepared.get(key);
    if (p) return p;
    const items = [], styles = [];
    for (const run of runs) {
      if (!run.text) continue;
      const chars = { ...type.chars, ...(run.chars ?? {}) };
      const face = faceOf(chars.fontFamily ?? type.family, chars.fontStyle ?? type.face), size = chars.size ?? type.size;
      let text = chars.capitalization === 'allCaps' ? run.text.toUpperCase() : run.text;
      if (type.para?.hyphenate !== false) text = hyphenate(text);
      const letterSpacing = (chars.tracking ?? 0) * size / 1000;
      items.push({ text, font: `${size}px "${face.name}"`, ...(letterSpacing ? { letterSpacing } : {}) });
      styles.push({ family: face.name, size, spacing: letterSpacing, fill: chars.fill ?? null, ascent: face.ascent * size, link: run.link, underline: chars.underline });
    }
    const base = faceOf(type.family, type.face);
    p = {
      type, items, styles, length: items.map((i) => [...i.text.replace(SOFT, '')].length),
      handle: items.length ? prepareRichInline(items) : null,
      ascent: Math.max(0, ...styles.map((s) => s.ascent)) || base.ascent * type.size,
      lines: new Map(),
    };
    p.total = p.length.reduce((a, b) => a + b, 0) + 1;
    if (prepared.size > 6000) prepared.clear();
    prepared.set(key, p);
    return p;
  }

  /** All line ends from a cursor to the end of a paragraph, for one measure. Cached: re-flowing is arithmetic. */
  function linesFrom(p, width, indent, cursor) {
    const key = `${width.toFixed(2)}|${indent}|${cursor ? [cursor.itemIndex, cursor.segmentIndex, cursor.graphemeIndex].join() : ''}`;
    let list = p.lines.get(key);
    if (list) return list;
    list = [];
    let at = cursor ?? undefined, first = true;
    for (;;) {
      const line = layoutNextRichInlineLineRange(p.handle, Math.max(4, width - (first ? indent : 0)), at);
      if (!line) break;
      list.push(line);
      at = line.end; first = false;
      if (list.length > 5000) break;
    }
    p.lines.set(key, list);
    return list;
  }

  /** An article's printable paragraphs, with bold/italic/links kept as runs. */
  function storyOf(article) {
    const key = (article.bodyFormat ?? 'markdown') + '|' + article.body;
    let story = stories.get(key);
    if (story) return story;
    try {
      const rich = composeSource(article.body, article.bodyFormat ?? 'markdown', markdownit);
      const bytes = new TextEncoder().encode(rich.text), decode = (a, b) => new TextDecoder().decode(bytes.subarray(a, b));
      const paragraphs = rich.paragraphs.length ? rich.paragraphs : [{ start: 0, end: bytes.length, style: 'OTE Body' }];
      story = {
        paragraphs: paragraphs.flatMap((paragraph) => {
          const cuts = new Set([paragraph.start, paragraph.end]);
          const spans = rich.spans.filter((s) => s.start < paragraph.end && s.end > paragraph.start);
          for (const s of spans) { cuts.add(Math.max(s.start, paragraph.start)); cuts.add(Math.min(s.end, paragraph.end)); }
          const edges = [...cuts].sort((a, b) => a - b), lines = [[]];
          for (let i = 0; i + 1 < edges.length; i++) {
            const inside = spans.filter((s) => s.start <= edges[i] && s.end >= edges[i + 1]);
            const chars = Object.assign({}, ...inside.map((s) => s.attrs ?? {}));
            const run = { ...(Object.keys(chars).length ? { chars } : {}), ...(inside.some((s) => s.kind === 'link') ? { link: true } : {}) };
            decode(edges[i], edges[i + 1]).split('\u2028').forEach((text, k) => { if (k) lines.push([]); lines.at(-1).push({ text, ...run }); });
          }
          return lines.map((runs, k) => ({ style: paragraph.style, runs, continues: k < lines.length - 1, continued: k > 0 }));
        }),
        words: rich.text.split(/\s+/).filter(Boolean).length, text: rich.text,
      };
    } catch (error) {
      story = { paragraphs: [], words: 0, text: '', error: error.message };
    }
    if (stories.size > 400) stories.clear();
    stories.set(key, story);
    return story;
  }

  function bodyParagraphs(article, type, sheet) {
    return storyOf(article).paragraphs.map((paragraph) => {
      let own = paragraph.style === 'OTE Body' ? type : namedType(paragraph.style, sheet);
      if (paragraph.continues || paragraph.continued) own = { ...own, para: { ...own.para, ...(paragraph.continues ? { spaceAfter: 0 } : {}), ...(paragraph.continued ? { firstLineIndent: 0, spaceBefore: 0 } : {}) } };
      return prepareParagraph(paragraph.runs, own);
    });
  }

  const columnsOf = (slot, exclusions = []) => {
    const [x, y, r, b] = slot.rect, n = slot.columns ?? 1, width = (r - x - gutter * (n - 1)) / n;
    return Array.from({ length: n }, (_, i) => {
      const x0 = x + i * (width + gutter);
      return { slotId: slot.id, x0, x1: x0 + width, y0: y, y1: b, exclusions: exclusions.filter((e) => e[0] < x0 + width && e[2] > x0 && e[1] < b && e[3] > y) };
    });
  };

  /**
   * Flow prepared paragraphs through columns from a position {p, cursor}.
   * Returns {end: position | null, overset (characters), lines?, count, leftover (points free after the last line)}.
   */
  function flow(paragraphs, columns, { start = null, paint = false, limit = Infinity } = {}) {
    let ci = 0, last = null, pending = 0, count = 0;
    const out = paint ? [] : null, used = columns.map(() => 0);
    const position = { p: start?.p ?? 0, cursor: start?.cursor ?? null };
    const stop = () => {
      let overset = 0;
      for (let p = position.p; p < paragraphs.length; p++) overset += paragraphs[p].total;
      const c = position.cursor;
      if (c) { const p = paragraphs[position.p]; for (let i = 0; i < c.itemIndex; i++) overset -= p.length[i]; overset -= Math.min(p.length[c.itemIndex] ?? 0, position.done ?? 0); }
      return { end: position.p < paragraphs.length ? { p: position.p, cursor: position.cursor, done: position.done } : null, overset: Math.max(0, overset), count, used, lines: out };
    };
    while (position.p < paragraphs.length) {
      const p = paragraphs[position.p], { para = {}, leading } = p.type, indent = position.cursor ? 0 : para.firstLineIndent ?? 0;
      if (last !== null && !position.cursor) pending += para.spaceBefore ?? 0;
      if (!p.handle) { // an empty paragraph still takes its line
        const col = columns[ci]; if (!col) return stop();
        const baseline = last === null ? col.y0 + p.ascent : last + leading + pending;
        if (baseline > col.y1 + EPS) { ci++; last = null; pending = 0; continue; }
        last = baseline; pending = para.spaceAfter ?? 0; position.p++; position.cursor = null; count++;
        used[ci] = last - col.y0;
        continue;
      }
      let cursor = position.cursor, list = null, li = 0, firstLine = !cursor, segments = null;
      // Keep with next: a question moves to the next column with the first lines of its answer.
      if (!cursor && para.keepWithNext && last !== null && columns[ci + 1] && last + pending + keptDepth(paragraphs, position.p, columns[ci].x1 - columns[ci].x0) > columns[ci].y1 + EPS) { ci++; last = null; pending = 0; }
      // Keep lines together: a paragraph never leaves one line at the foot or the head of a column.
      let stopAt = Infinity, set = 0;
      if (!cursor && para.keepLinesTogether && !para.keepAllLines && columns[ci] && columns[ci + 1] && !columns[ci].exclusions?.length) {
        const col = columns[ci], n = linesFrom(p, col.x1 - col.x0 - (para.leftIndent ?? 0) - (para.rightIndent ?? 0), indent, null).length, first = last === null ? col.y0 + p.ascent : last + leading + pending, room = Math.floor((col.y1 + EPS - first) / leading) + 1, head = para.keepFirst ?? 2, tail = para.keepLast ?? 2;
        if (room < n && last !== null && (room < Math.min(head, n) || Math.min(room, n - tail) < head)) { ci++; last = null; pending = 0; } else if (room < n && n - room < tail && n - tail >= head) stopAt = n - tail;
      }
      for (;;) {
        const col = columns[ci];
        if (!col || count >= limit) return stop();
        const baseline = last === null ? col.y0 + p.ascent : last + leading + pending;
        if (baseline > col.y1 + EPS || set === stopAt) { stopAt = Infinity; ci++; last = null; pending = 0; segments = null; list = null; continue; }
        const left = para.leftIndent ?? 0, right = para.rightIndent ?? 0;
        let x0 = col.x0 + left, width = col.x1 - col.x0 - left - right, line;
        if (col.exclusions?.length) {
          if (!segments) {
            segments = [[x0, x0 + width]];
            for (const e of col.exclusions) if (e[1] < baseline + p.type.size * 0.25 && e[3] > baseline - p.ascent * 0.8) segments = segments.flatMap(([a, b]) => (e[0] >= b || e[2] <= a ? [[a, b]] : [[a, e[0]], [e[2], b]].filter(([m, n]) => n - m >= p.type.size * 1.5)));
          }
          if (!segments.length) { last = baseline; pending = 0; segments = null; if (baseline - col.y0 > col.y1) return stop(); continue; }
          const [a, b] = segments.shift(); x0 = a; width = b - a; list = null;
          line = linesFrom(p, width, firstLine ? indent : 0, cursor)[0];
          if (!segments.length) segments = null;
        } else {
          if (!list) { list = linesFrom(p, width, firstLine ? indent : 0, cursor); li = 0; list.width = width; }
          else if (Math.abs(list.width - width) > 0.05) { list = linesFrom(p, width, 0, cursor); li = 0; }
          line = list[li++];
        }
        if (!line) { position.p++; position.cursor = null; position.done = 0; pending = para.spaceAfter ?? 0; break; }
        const isLast = !layoutHasMore(list, li, p, width, line);
        if (paint) out.push(paintLine(p, line, { x: x0 + (firstLine ? indent : 0), width: width - (firstLine ? indent : 0), baseline, column: ci, slotId: col.slotId, isLast, align: para.align }));
        count++; set++;
        cursor = line.end; firstLine = false;
        const tail = line.fragments.at(-1);
        position.cursor = cursor; position.done = tail ? endOffset(p, tail) : position.done;
        if (!segments) { last = baseline; pending = 0; }
        used[ci] = baseline - col.y0;
        if (isLast) { last = baseline; segments = null; position.p++; position.cursor = null; position.done = 0; pending = para.spaceAfter ?? 0; break; }
      }
    }
    return stop();
  }
  /** From the line above a kept paragraph to the last line that must share its column. */
  function keptDepth(paragraphs, from, width) {
    let depth = 0;
    for (let i = from; i < paragraphs.length; i++) {
      const p = paragraphs[i], { para = {}, leading } = p.type, measure = width - (para.leftIndent ?? 0) - (para.rightIndent ?? 0), count = p.handle ? linesFrom(p, measure, para.firstLineIndent ?? 0, null).length : 1;
      if (i > from) depth += (paragraphs[i - 1].type.para?.spaceAfter ?? 0) + (para.spaceBefore ?? 0);
      if (!para.keepWithNext || i === paragraphs.length - 1) {
        const head = para.keepFirst ?? 2, whole = para.keepLinesTogether && (para.keepAllLines || count < head + (para.keepLast ?? 2));
        return depth + leading * (i === from || whole ? count : Math.min(count, Math.max(paragraphs[i - 1].type.para.keepWithNext, para.keepLinesTogether ? head : 0)));
      }
      depth += leading * count;
    }
    return depth;
  }
  const layoutHasMore = (list, li, p, width, line) => (list ? li < list.length : linesFrom(p, width, 0, line.end).length > 0);
  // Approximate characters consumed inside an item, for the overset count editors see.
  function endOffset(p, fragment) {
    try { const line = materializeRichInlineLineRange(p.handle, { fragments: [fragment], width: 0, end: { itemIndex: 0, segmentIndex: 0, graphemeIndex: 0 } }); return [...p.items[fragment.itemIndex].text.slice(0, line.fragments[0].sourceEnd).replace(SOFT, '')].length; } catch { return 0; }
  }

  function paintLine(p, range, { x, width, baseline, column, slotId, isLast, align }) {
    const line = materializeRichInlineLineRange(p.handle, range), runs = [];
    let at = 0;
    for (const f of line.fragments) {
      const style = p.styles[f.itemIndex];
      at += f.gapBefore;
      runs.push({ x: at, text: f.text.replace(SOFT, ''), gap: f.gapBefore > 0, ...style });
      at += f.occupiedWidth;
    }
    const free = width - at;
    let shift = 0, word = 0;
    if (align === 'center') shift = free / 2;
    else if (align === 'right') shift = free;
    else if ((align === 'leftJustified' || align === 'justify') && !isLast && free > 0) {
      const spaces = runs.reduce((n, r) => n + (r.text.match(/ /g)?.length ?? 0) + (r.gap ? 1 : 0), 0);
      if (spaces) { word = free / spaces; let extra = 0; for (const r of runs) { if (r.gap) extra += word; r.x += extra; extra += (r.text.match(/ /g)?.length ?? 0) * word; } }
    }
    for (const r of runs) r.x += x + shift;
    return { y: baseline, x: x + shift, width: at, right: x + width, column, slotId, word, runs };
  }

  /** Lay plain text (with optional emphasis) in one frame. */
  function setText(slot, text, sheet, { paint = true, rect = slot.rect } = {}) {
    const type = slotType(slot, sheet), ranges = emphasisRanges(text, slot.emphasis);
    let offset = 0;
    const paragraphs = text.split('\n').map((value) => {
      const from = offset, runs = [];
      offset += value.length + 1;
      let at = from;
      for (const r of [...ranges, null]) {
        const start = r ? Math.min(Math.max(r.start, at), from + value.length) : from + value.length, end = r ? Math.min(Math.max(r.end, at), from + value.length) : start;
        if (start > at) runs.push({ text: text.slice(at, start) });
        if (r && end > start) runs.push({ text: text.slice(start, end), chars: r.chars });
        at = Math.max(at, end);
      }
      return prepareParagraph(runs, type);
    });
    const columns = columnsOf({ ...slot, rect });
    const result = flow(paragraphs, columns, { paint });
    if (paint && result.lines.length && ['center', 'bottom'].includes(slot.verticalJustification)) {
      const bottom = result.lines.at(-1).y + faceOf(type.family, type.face).descent * type.size, room = rect[3] - bottom, by = slot.verticalJustification === 'center' ? room / 2 : room;
      if (by > 0) for (const l of result.lines) l.y += by;
    }
    return { type, ...result };
  }

  /** Lines and frame height a text needs at a width. `safety` narrows the measure so the engine never needs an extra line. */
  function measureText(slot, text, template, width, { safety = 0.985 } = {}) {
    const sheet = sheetFor(template), type = slotType(slot, sheet);
    if (!text) return { lines: 0, height: 0, type };
    const n = slot.columns ?? 1;
    const { count, used } = setText({ ...slot, columns: n }, text, sheet, { paint: false, rect: [0, 0, width * safety, 4000] });
    const face = faceOf(type.family, type.face);
    return { lines: count, height: Math.ceil((Math.max(...used) + face.descent * type.size) * 100) / 100, type };
  }

  /** Rich text ({text, paragraphs|paras, spans} with UTF-8 ranges) as prepared paragraphs. `typeFor` gives a paragraph's type. */
  function richParagraphs(rich, typeFor) {
    const bytes = new TextEncoder().encode(rich.text), decode = (from, to) => new TextDecoder().decode(bytes.subarray(from, to)), list = rich.paras ?? rich.paragraphs ?? [];
    return (list.length ? list : [{ start: 0, end: bytes.length, style: 'OTE Body' }]).map((p) => {
      const spans = (rich.spans ?? []).filter((q) => (q.attrs || q.kind === 'link') && q.start < p.end && q.end > p.start), edges = [...new Set([p.start, p.end, ...spans.flatMap((q) => [Math.max(q.start, p.start), Math.min(q.end, p.end)])])].sort((m, n) => m - n);
      return prepareParagraph(edges.slice(0, -1).map((from, i) => { const over = spans.filter((q) => q.start <= from && q.end >= edges[i + 1]), chars = Object.assign({}, ...over.map((q) => q.attrs ?? {})); return { text: decode(from, edges[i + 1]), ...(Object.keys(chars).length ? { chars } : {}) }; }), typeFor(p));
    });
  }
  // Section text: every paragraph has a style of the section's own, or a named one.
  const drawnTypes = (styles, sheet) => (p) => (styles[p.style] ? slotType({ role: 'body', style: styles[p.style] }, sheet) : namedType(p.style, sheet));
  function measureRich(part, styles, template, width) {
    const list = richParagraphs(part, drawnTypes(styles, sheetFor(template))), { used, count, lines } = flow(list, [{ slotId: '', x0: 0, x1: width - 0.4, y0: 0, y1: 1e6 }], { paint: true }), type = list.at(-1).type;
    return { height: Math.ceil((used[0] + faceOf(type.family, type.face).descent * type.size) * 100) / 100, lines: count, widest: Math.max(0, ...lines.map((l) => l.width)) };
  }
  /** The least depth that holds a text in its columns. */
  function balanceRich(part, styles, template, width) {
    const list = richParagraphs(part, drawnTypes(styles, sheetFor(template))), n = part.columns, w = (width - gutter * (n - 1)) / n, columns = (h) => Array.from({ length: n }, (_, i) => ({ slotId: '', x0: i * (w + gutter), x1: i * (w + gutter) + w - 0.4, y0: 0, y1: h }));
    const total = flow(list, [{ slotId: '', x0: 0, x1: w - 0.4, y0: 0, y1: 1e6 }]).used[0], fits = (h) => { const set = flow(list, columns(h)); return set.end ? null : set; };
    let lo = total / n * 0.8, hi = total + 20;
    for (let i = 0; i < 18 && hi - lo > 0.4; i++) { const mid = (lo + hi) / 2; if (fits(mid)) hi = mid; else lo = mid; }
    const set = fits(hi), descent = Math.max(...list.map((p) => faceOf(p.type.family, p.type.face).descent * p.type.size));
    return { height: Math.ceil((Math.max(...set.used) + descent) * 100) / 100, lines: set.count };
  }

  const captionOf = (photo, part) => {
    if (part === 'credit') return photo?.credit ?? '';
    if (part === 'caption') return photo?.captionText ?? photo?.caption ?? '';
    return photo?.caption ?? '';
  };

  /**
   * Set one page. options: {template, articles (in slot order), issue, pageNumber, starts: {articleId: position},
   * articleIds (cover features), references, sizeOf(photo) → {width, height}}.
   */
  function layoutPage({ template, articles = [], issue = null, pageNumber = 2, starts = {}, sizeOf = () => null, references, paint = true, bodies = true }) {
    const sheet = sheetFor(template), { design } = sheet, colour = (name) => swatchColour(name, design);
    let page = template;
    const isCover = template.kind === 'cover';
    if (isCover && issue && !(template.sourceCover && !articles.length)) { try { page = resolveCover(template, issue, articles.map((a) => a.id), references ?? null, { allowPendingReferences: true }); } catch { /* the cover form reports it */ } }
    if (design) page = resolveFields(page, issue, design);
    if (page.slots.some((s) => s.role === 'photo' && s.captionClose)) {
      const moved = new Map();
      for (const slot of page.slots) if (slot.role === 'photo' && slot.captionClose && slot.enabled !== false) {
        const photo = articles[slot.articleIndex ?? 0]?.photos?.[slot.photoIndex ?? 0];
        if (photo) for (const [id, rect] of closePhotoText(slot, page.slots, slot.fit === 'contain' ? sizeOf(photo) : null, photo)) moved.set(id, rect);
      }
      page = { ...page, slots: page.slots.map((s) => (moved.has(s.id) ? { ...s, rect: moved.get(s.id) } : s)) };
    }
    const visible = page.slots.filter((s) => s.enabled !== false && (!s.side || s.side === (pageNumber % 2 === 0 ? 'left' : 'right')));
    const frames = [], story = {}, counts = {};
    const wraps = visible.filter((s) => s.role === 'wrap' && s.points).map((s) => { const o = s.offset ?? 0, xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]); return [Math.min(...xs) - o, Math.min(...ys) - o, Math.max(...xs) + o, Math.max(...ys) + o]; });
    const textFrame = (slot, text, extra = {}) => {
      if (!text) return;
      const set = setText(slot, text, sheet, { paint });
      frames.push({ id: slot.id, role: slot.role, rect: slot.rect, slot, text, articleIndex: slot.articleIndex, articleId: articles[slot.articleIndex ?? 0]?.id && 'articleIndex' in slot ? articles[slot.articleIndex].id : null, type: set.type, lines: set.lines ?? [], count: set.count, overset: set.overset, ...extra });
    };
    for (const slot of visible) {
      const ai = slot.articleIndex ?? 0, article = 'articleIndex' in slot ? articles[ai] ?? null : null;
      if (slot.role === 'headline') textFrame(slot, article ? article.title : String(slot.text || 'ILLUSTRATIVE COVER TITLE'));
      else if (slot.role === 'byline') textFrame(slot, (slot.bylinePrefix ?? '') + (article ? article.author || 'Author not provided' : slot.text || ''));
      else if (slot.role === 'caption') {
        const photo = article?.photos?.[slot.photoIndex ?? 0];
        const text = slot.captionPart ? captionOf(photo, slot.captionPart) || slot.text || '' : photo ? photo.caption || 'Caption not provided' : slot.text || '';
        if (String(text).trim()) textFrame(slot, String(text), { photoIndex: slot.photoIndex ?? 0, photoId: photo?.id ?? null });
      } else if (slot.role === 'folio') textFrame(slot, `${pageNumber}  |  ${issue?.issue?.title || 'OVER THE EDGE'}  |  ${issue?.issue?.date || ''}`);
      else if (slot.role === 'text') { const text = slot.field === 'pageNumber' ? String(pageNumber) : slot.text; if (text) textFrame(slot, String(text)); }
      else if (slot.role === 'photo' || slot.role === 'ad' || slot.role === 'piece') {
        let photo = null, path = slot.asset ?? null, index = null;
        if (!path && slot.role === 'photo' && article) { index = slot.photoIndex ?? counts[ai] ?? 0; counts[ai] = index + 1; photo = article.photos?.[index] ?? null; path = photo?.path ?? null; }
        if (slot.drawn) {
          const lines = [], decor = [], tinted = (name, tint = 1) => mixWhite(colour(name), tint);
          let overset = 0;
          for (const part of slot.drawn.parts) {
            if (part.t !== 'text') { decor.push({ ...(part.points ? { points: part.points } : { rect: part.rect }), colour: part.fill ? tinted(part.fill, part.tint) : null, stroke: part.stroke ? { weight: part.stroke.weight, colour: tinted(part.stroke.swatch, part.stroke.tint), dash: part.stroke.dash } : null, radius: part.radius ?? 0, open: part.open, curve: part.curve }); continue; }
            const set = flow(richParagraphs(part, drawnTypes(slot.drawn.styles, sheet)), columnsOf({ id: slot.id, rect: part.rect, columns: part.columns ?? 1 }), { paint });
            if (part.turn) for (const line of set.lines ?? []) line.turn = [part.turn, (part.rect[0] + part.rect[2]) / 2, (part.rect[1] + part.rect[3]) / 2];
            overset += set.overset; lines.push(...(set.lines ?? []));
          }
          frames.push({ id: slot.id, role: 'piece', rect: slot.rect, slot, text: slot.text, lines, decor, overset, over: slot.drawn.over ?? null, problem: slot.drawn.problem, count: lines.length, structured: true, section: true });
          continue;
        }
        const fields = slot.fields ?? {};
        let structured = null;
        if (!path && slot.role === 'piece') { try { structured = structuredContent(slot, fields, markdownit); } catch { /* shown as an empty block */ } }
        if (structured) {
          const [x, y, r, b] = slot.rect, lines = [];
          let overset = 0;
          const parts = structured.separate ? structured.parts : [{ ...slot, rich: structured.rich, whole: true }];
          for (const part of parts) {
            const rect = part.whole ? slot.rect : [x + part.rect[0] * (r - x), y + part.rect[1] * (b - y), x + part.rect[2] * (r - x), y + part.rect[3] * (b - y)];
            const type = part.whole ? slotType({ ...slot, role: 'body' }, sheet) : typeof part.style === 'object' ? slotType({ role: 'body', style: part.style }, sheet) : slotType({ role: 'body', style: part.style, fontSize: part.fontSize, leading: part.leading, chars: part.chars, para: part.para }, sheet);
            const list = richParagraphs(part.rich, (p) => (p.style === 'OTE Body' ? type : namedType(p.style, sheet)));
            const set = flow(list, columnsOf({ id: slot.id, rect, columns: part.columns ?? 1 }), { paint });
            overset += set.overset; lines.push(...(set.lines ?? []));
          }
          frames.push({ id: slot.id, role: slot.role, rect: slot.rect, slot, lines, overset, count: lines.length, structured: true });
          continue;
        }
        const size = photo ? sizeOf(photo) : slot.size ?? null, record = photo ?? {};
        const zoom = slot.zoom ?? (slot.asset ? undefined : record.zoom) ?? 1, focus = slot.focus ?? (slot.asset ? undefined : record.focus) ?? { x: 0.5, y: 0.5 };
        const fit = slot.fit ?? (slot.role === 'photo' ? 'cover' : 'contain');
        const frame = { id: slot.id, role: slot.role, rect: slot.rect, slot, path, assetRoot: slot.asset && slot.assetRoot !== 'issue' ? 'library' : 'issue', photo, photoIndex: index, articleIndex: slot.articleIndex, articleId: article?.id ?? null, fit, focus, zoom, stroke: slot.stroke ? { weight: slot.stroke.weight, colour: colour(slot.stroke.swatch) } : null, label: slot.text ?? '' };
        if (size) {
          const w = slot.rect[2] - slot.rect[0], h = slot.rect[3] - slot.rect[1], scale = (fit === 'cover' ? Math.max(w / size.width, h / size.height) : Math.min(w / size.width, h / size.height)) * (fit === 'cover' ? zoom : 1);
          frame.size = size; frame.ppi = Math.round(72 / scale); frame.soft = frame.ppi < PRINT_PPI;
          frame.crop = fit === 'contain' ? 0 : Math.round((1 - (1 - cropLoss(size.width / size.height, w / h)) / (zoom * zoom)) * 1000) / 1000;
        }
        frames.push(frame);
      } else if (slot.role === 'wrap') frames.push({ id: slot.id, role: 'wrap', rect: slot.rect ?? null, slot });
    }
    if (bodies) for (let ai = 0; ai < (isCover ? 0 : articles.length); ai++) {
      const article = articles[ai], own = visible.filter((s) => s.role === 'body' && (s.articleIndex ?? 0) === ai);
      if (!own.length) continue;
      const ids = page.bodyFlows?.[ai] ?? own.map((s) => s.id), ordered = ids.map((id) => own.find((s) => s.id === id)).filter(Boolean);
      const start = starts[article.id] ?? null, type = start?.type ?? slotType(ordered[0], sheet);
      const list = bodyParagraphs(article, type, sheet), columns = ordered.flatMap((s) => columnsOf(s, s.ignoreWrap ? [] : wraps));
      const set = start?.done === true ? { end: null, overset: 0, count: 0, used: columns.map(() => 0), lines: [] } : flow(list, columns, { start, paint });
      const capacity = columns.reduce((n, c) => n + Math.max(0, Math.floor((c.y1 - c.y0) / type.leading)), 0);
      const free = columns.reduce((n, c, i) => n + Math.max(0, Math.floor((c.y1 - c.y0 - (set.used[i] || 0) + EPS) / type.leading)), 0);
      story[article.id] = { end: set.end ? { ...set.end, type } : null, overset: set.overset, lines: set.count, capacity, freeLines: set.end ? 0 : free, type, words: storyOf(article).words, error: storyOf(article).error };
      for (const slot of ordered) frames.push({ id: slot.id, role: 'body', rect: slot.rect, slot, articleIndex: ai, articleId: article.id, type, lines: paint ? set.lines.filter((l) => l.slotId === slot.id) : [], overset: slot === ordered.at(-1) ? set.overset : 0, last: slot === ordered.at(-1), first: slot === ordered[0], tableOfLines: columns.filter((c) => c.slotId === slot.id).length });
    }
    // Paint order follows the recipe's.
    const order = new Map(page.slots.map((s, i) => [s.id, i]));
    frames.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
    for (const frame of frames) for (const line of frame.lines ?? []) for (const run of line.runs) run.colour = colour(run.fill);
    return { frames, story, template: page, pageNumber, design: template.design ?? null, art: template.art ?? null };
  }

  /** Total column height an article needs at a measure: how the planner sizes stories before drawing pages. */
  function storyHeight(article, template, slot, width) {
    const sheet = sheetFor(template), type = slotType({ role: 'body', ...slot }, sheet), list = bodyParagraphs(article, type, sheet);
    const { used, count } = flow(list, [{ slotId: '', x0: 0, x1: width, y0: 0, y1: 1e6 }]);
    return { height: used[0], lines: count, leading: type.leading, words: storyOf(article).words, error: storyOf(article).error };
  }

  const clear = () => { prepared.clear(); stories.clear(); sheets.clear(); };
  return { layoutPage, measureText, measureRich, balanceRich, markdownit, storyHeight, storyOf, sheetFor, slotType: (slot, template) => slotType(slot, sheetFor(template)), gutter, clear, colour: (name, template) => swatchColour(name, sheetFor(template).design), utf8Length };
}
