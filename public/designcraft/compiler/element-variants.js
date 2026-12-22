// What can be done with the thing the editor clicked: every variant is a named edit of the issue
// model (live-issue.js). Nothing here is stored. The view applies an edit to a copy, sets the pages
// it touches, and shows the picture and what it costs before the editor chooses it.
import { BODY_LOOKS, BYLINE_LOOKS, CAPTION_LOOKS, accentOf, bodyOf, bylineSlot, captionSlots, composePage, headlineLeading, photosOf } from './layout-composer.js';
import { addSection, sectionAt, sectionChoices, sectionGroups, sectionsOn } from './live-sections.js';
import { BODY_FONTS, FONT_CHOICES, fontChars, fontChoice } from './type-choices.js';
import { ARRANGEMENTS, defaultSpec, patternsFor } from './layout-patterns.js';
import { SAMPLE_COVER, choicesOf, coverPage, draftContext, editPlacement, editTemplate, flowOf, isProtected, keepSections, layoutIssue, libraryOptions, openPage, overLines, runStory, settle, startsFor, useLibraryPage, usePage, withArticles } from './live-issue.js';
import { pageBlocks } from './reservations.js';

const clone = (v) => structuredClone(v);
const pageOf = (model, id) => model.pages.find((p) => p.id === id);
const specOf = (template, ai) => template.composer?.stories[ai] ?? null;
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/** Apply a slot change to a story's frames of one role on a library page. */
const eachSlot = (template, ai, role, fn) => { for (const s of template.slots) if (s.role === role && (s.articleIndex ?? 0) === ai && 'articleIndex' in s) fn(s); };
const merge = (object, fields) => { for (const [k, v] of Object.entries(fields)) if (v === undefined) delete object[k]; else object[k] = v; };

// ---- setters: one per kind of thing, for composed and library pages alike -----------------------------

export function setHeadline(model, pageId, ai, fields) {
  return editTemplate(model, pageId, (t) => {
    const spec = specOf(t, ai);
    if (spec) { spec.headline = { ...(spec.headline ?? {}) }; merge(spec.headline, fields); return; }
    eachSlot(t, ai, 'headline', (s) => {
      const h = { ...(s.look ?? {}), ...fields };
      s.look = h;
      if (h.size) { s.fontSize = h.size; s.leading = h.leading ?? headlineLeading(h.size); } else if (h.align || h.caps || h.fill || h.tracking || h.font) { s.fontSize ??= s.style?.size ?? 24; s.leading ??= headlineLeading(s.fontSize); }
      merge(s, { emphasis: h.emphasis });
      if (s.fontSize) { s.para = { hyphenate: false, ...(h.align ? { align: h.align } : {}) }; s.chars = { ...fontChars(h.font), ...(h.caps ? { capitalization: 'allCaps' } : {}), ...(h.fill ? { fill: h.fill } : {}), ...(h.tracking ? { tracking: h.tracking } : {}) }; }
    });
  });
}
const headlineOf = (template, ai) => specOf(template, ai)?.headline ?? template.slots.find((s) => s.role === 'headline' && (s.articleIndex ?? 0) === ai)?.look ?? {};

/** Body text is one thread, so its look changes on every page of the story. */
export function setBody(model, articleId, body) {
  let next = model;
  for (const id of flowOf(model, articleId)) next = editTemplate(next, id, (t, page) => {
    const ai = page.articleIds.indexOf(articleId), spec = specOf(t, ai);
    if (spec) { merge(spec, { body: body ?? undefined }); return; }
    eachSlot(t, ai, 'body', (s) => { for (const k of ['fontSize', 'leading', 'para', 'chars', 'textLook']) delete s[k]; Object.assign(s, bodyOf({ body }), body ? { textLook: body } : {}); });
  });
  return next;
}
export function setColumns(model, pageId, ai, columns) {
  return editTemplate(model, pageId, (t) => { const spec = specOf(t, ai); if (spec) merge(spec, { columns }); else eachSlot(t, ai, 'body', (s) => { s.columns = columns ?? 1; }); });
}
export function setByline(model, pageId, ai, fields) {
  return editTemplate(model, pageId, (t) => {
    const spec = specOf(t, ai);
    if (spec) { spec.byline = { ...(spec.byline ?? {}) }; merge(spec.byline, fields); return; }
    eachSlot(t, ai, 'byline', (s) => { const look = { ...(s.bylineLook ?? {}), ...fields }; if ('look' in fields || 'font' in fields) { delete s.style; delete s.bylinePrefix; Object.assign(s, bylineSlot(look.look, t.design ?? null, look.font)); s.bylineLook = look; } if (fields.place) s.enabled = fields.place !== 'none'; });
  });
}
/** The same change to every story's headline or byline, on every page that is not locked. */
export function setEvery(model, setter, fields) {
  let next = model;
  for (const page of model.pages) if (page.template.kind !== 'cover' && !isProtected(model, page)) page.articleIds.forEach((_, ai) => { next = setter(next, page.id, ai, fields); });
  return next;
}
const holds = (block, index) => (block.photos ? block.photos.includes(index) : !['quote', 'section'].includes(block.kind) && block.photo === index);
const blockOf = (spec, index) => (spec?.blocks ?? []).find((b) => holds(b, index)) ?? null;
/** Focus, zoom, fit, border and shape of one photo. */
export function setPhoto(model, pageId, ai, index, fields, slotId = null) {
  return editTemplate(model, pageId, (t) => {
    const block = blockOf(specOf(t, ai), index);
    if (block) { const own = block.photos ? ((block.styles ??= {})[index] ??= {}) : block; merge(own, fields); return; }
    for (const s of t.slots) if (s.id === slotId) merge(s, Object.fromEntries(Object.entries(fields).filter(([k]) => ['fit', 'focus', 'zoom', 'stroke'].includes(k))));
  });
}
const photoStyle = (template, ai, index, slotId) => { const b = blockOf(specOf(template, ai), index); return (b ? (b.photos ? b.styles?.[index] : b) : template.slots.find((s) => s.id === slotId)) ?? {}; };
export function setCaption(model, pageId, ai, look, index = null) {
  return editTemplate(model, pageId, (t) => {
    const spec = specOf(t, ai), block = index === null ? null : blockOf(spec, index);
    if (spec) { if (block) block.caption = look; else { spec.caption = look; for (const b of spec.blocks ?? []) delete b.caption; } return; }
    const looks = captionSlots(look, t.design ?? null);
    eachSlot(t, ai, 'caption', (s) => { if (index !== null && (s.photoIndex ?? 0) !== index) return; const own = looks[s.captionPart ?? 'caption'] ?? looks.credit; s.enabled = look !== 'none' && !(look === 'credit' && s.captionPart === 'caption'); if (own && look !== 'house') s.style = own.style; });
  });
}
/** Put another photo in a frame. If that photo is already on the page the two change places. */
export function swapPhoto(model, pageId, ai, from, to, slotId = null) {
  const turn = (i) => (i === from ? to : i === to ? from : i), plain = (own) => { for (const k of ['focus', 'zoom', 'aspect', 'locked']) delete own[k]; };
  return editTemplate(model, pageId, (t) => {
    const spec = specOf(t, ai);
    if (spec) {
      for (const b of spec.blocks) if (holds(b, from) || holds(b, to)) {
        if (b.photos) { b.photos = b.photos.map(turn); if (b.styles) b.styles = Object.fromEntries(Object.entries(b.styles).map(([k, v]) => { plain(v); return [turn(Number(k)), v]; })); } else { b.photo = turn(b.photo); plain(b); }
      }
      return;
    }
    for (const s of t.slots) if ((s.articleIndex ?? 0) === ai && 'photoIndex' in s && (s.role === 'photo' || s.role === 'caption')) { s.photoIndex = turn(s.photoIndex); if (s.id === slotId) { delete s.focus; delete s.zoom; } }
  });
}
/** Blocks of a story. Sections beside it are kept unless the new blocks already carry them. */
export const setBlocks = (model, pageId, ai, blocks, pattern) => editTemplate(model, pageId, (t) => { const own = t.composer.stories[ai], here = new Set(blocks.filter((b) => b.kind === 'section').map((b) => b.section.id)); own.blocks = [...blocks, ...(own.blocks ?? []).filter((b) => b.kind === 'section' && !here.has(b.section.id))]; if (pattern) { t.composer.pattern = pattern.key; t.name = pattern.name; } });
/** The face of a cover line. Lines of one kind (every featured title, every page number) change together. */
function setCoverFont(model, tools, pageId, like, font) {
  return editTemplate(model, pageId, (t) => {
    const house = new Map((tools.library.templates.find((x) => x.id === t.id)?.slots ?? []).map((s) => [s.id, s.style])), f = fontChoice(font);
    for (const s of t.slots) if (s.role === 'text' && s.style && (s.id === like.id || (like.field === 'featureTitle' && s.field === 'featureTitle') || (like.cardPart && s.cardPart === like.cardPart))) {
      const own = house.get(s.id) ?? s.style;
      merge(s, { coverFont: f ? font : undefined });
      s.style = { ...s.style, fontFamily: f?.family ?? own.fontFamily, fontStyle: f?.face ?? own.fontStyle };
    }
  });
}
export const setCover = (model, fields) => ({ ...model, cover: { ...model.cover, ...fields } });

// ---- the menu --------------------------------------------------------------------------------------

const POINTS = { left: [0.15, 0.5], centre: [0.5, 0.5], right: [0.85, 0.5], top: [0.5, 0.12], upper: [0.5, 0.3], lower: [0.5, 0.7], bottom: [0.5, 0.88] };
const NAMES = { left: 'Keep the left', centre: 'Keep the centre', right: 'Keep the right', top: 'Keep the top', upper: 'Keep the upper part', lower: 'Keep the lower part', bottom: 'Keep the bottom' };
const quoteCandidates = (text) => (text.replace(/\s+/g, ' ').match(/[“"][^”"]{40,190}[”"]|[^.!?]{40,150}[.!?]/g) ?? []).map((q) => q.trim()).filter((q) => q.split(' ').length > 6)
  .map((q) => ({ q, score: (/^[“"]/.test(q) ? 2 : 0) + (/\b(I|we|you|my|our)\b/i.test(q) ? 1 : 0) - Math.abs(q.length - 95) / 90 })).sort((a, b) => b.score - a.score).slice(0, 4).map((x) => x.q);

/**
 * Variant groups for a selected frame, or the whole page when `frame` is null.
 * Each item: {key, label, current, edit(model) → model | {model, error}}. `settled: true` marks edits that set their own pages.
 */
export function variantGroups(model, tools, pageId, frame = null) {
  const page = pageOf(model, pageId), { template } = page, cover = template.kind === 'cover', groups = [];
  const group = (key, title, items, note) => { const list = items.filter(Boolean); if (list.length) groups.push({ key, title, note, items: list.map((i) => ({ ...i, key: key + ':' + i.key })) }); };
  const ai = frame?.articleIndex ?? 0, article = cover ? null : model.articles.get(page.articleIds[ai]) ?? null, spec = specOf(template, ai), ink = accentOf(template.design ?? null);
  const role = frame?.role, faces = (now, apply, own = 'The design’s own') => [{ key: 'house', label: own, current: !now, edit: (m) => apply(m, undefined) }, ...FONT_CHOICES.map((f) => ({ key: f.key, label: f.label, detail: f.note, current: now === f.key, edit: (m) => apply(m, f.key) }))];
  /** A new layout keeps the sections beside its stories. */
  const keep = (fn) => (m) => { const r = fn(m); return r.error ? r : keepSections(m, r.model ?? r, tools).model; };
  if (frame && sectionAt(page, frame.id)) { sectionGroups(model, tools, pageId, frame.id, group, { isProtected, openPage: (m, p) => openPage(m, tools, p.id, p.pageNumber, p) }); return groups; }

  if (role === 'headline' && article) {
    const now = headlineOf(template, ai), set = (key, label, fields) => ({ key, label, current: Object.entries(fields).every(([k, v]) => same(now[k], v)), edit: (m) => setHeadline(m, pageId, ai, fields) });
    const words = article.title.split(/\s+/).length, colon = article.title.indexOf(':'), lead = colon > 0 ? article.title.slice(0, colon + 1).split(/\s+/).length : Math.min(2, words);
    const none = { emphasis: undefined, caps: undefined, fill: undefined, align: undefined, tracking: undefined };
    group('head-look', 'Looks', [
      set('house', 'House', { ...none, size: undefined, max: undefined, lines: undefined }),
      set('poster', 'Poster, two colours', { ...none, size: undefined, max: 66, lines: 3, emphasis: [{ words: lead, chars: { fill: ink } }] }),
      set('large', 'As large as three lines allow', { ...none, size: undefined, max: 54, lines: 3 }),
      set('one-line', 'One line', { ...none, size: undefined, max: 66, lines: 1 }),
      set('kicker', 'Large start, smaller rest', { ...none, size: 28, emphasis: [{ words: lead, chars: { size: 40, fill: ink } }] }),
      set('caps', 'Capitals', { ...none, size: undefined, max: 30, caps: true }), set('caps-green', 'Capitals in green', { ...none, size: undefined, max: 30, caps: true, fill: ink }),
      set('centred', 'Centred', { ...none, size: undefined, align: 'center' }), set('centred-green', 'Centred in green', { ...none, size: undefined, align: 'center', fill: ink }),
      set('last-green', 'Last words in green', { ...none, size: undefined, emphasis: [{ from: Math.max(0, words - 2), words: 2, chars: { fill: ink } }] }),
      set('tight', 'Tight and large', { ...none, size: undefined, max: 46, lines: 3, tracking: -20 }), set('wide', 'Spaced capitals', { ...none, size: 24, caps: true, tracking: 60 }),
    ]);
    group('head-font', 'Font', faces(now.font, (m, font) => setHeadline(m, pageId, ai, { font })), 'This headline');
    group('head-font-all', 'Font of every headline', faces(now.font, (m, font) => setEvery(m, setHeadline, { font })), 'Every story on every unlocked page');
    group('head-size', 'Size', [18, 20, 22, 24, 26, 28, 30, 32, 34, 38, 42, 46, 54, 66].map((size) => set(size, `${size} pt`, { size })));
    group('head-align', 'Alignment', [set('left', 'Left', { align: undefined }), set('center', 'Centred', { align: 'center' }), set('right', 'Right', { align: 'right' })]);
    group('head-colour', 'Colour', [set('ink', 'Black', { fill: undefined, emphasis: undefined }), set('green', 'Green', { fill: ink, emphasis: undefined }), ...[1, lead, Math.ceil(words / 2)].filter((n, i, a) => n < words && a.indexOf(n) === i).map((n) => set('first-' + n, `First ${n === 1 ? 'word' : n + ' words'} in green`, { fill: undefined, emphasis: [{ words: n, chars: { fill: ink } }] })), set('rest', 'Green, first words black', { fill: ink, emphasis: [{ words: lead, chars: { fill: '[Black]' } }] })]);
    if (spec) group('head-span', 'Width', [1, 2, 3].map((n) => ({ key: n, label: n === 3 ? 'Across the story' : `Over ${n} column${n > 1 ? 's' : ''}`, current: (spec.headlineSpan ?? 3) === n, edit: (m) => editTemplate(m, pageId, (t) => merge(t.composer.stories[ai], { headlineSpan: n === 3 ? undefined : n })) })));
  }
  if (role === 'byline' && article) {
    const now = spec?.byline ?? frame.slot?.bylineLook ?? {};
    group('byline', 'Looks', BYLINE_LOOKS.map((l) => ({ key: l.key, label: l.label, current: (now.look ?? 'house') === l.key, edit: (m) => setByline(m, pageId, ai, { look: l.key === 'house' ? undefined : l.key }) })));
    group('byline-font', 'Font', faces(now.font, (m, font) => setByline(m, pageId, ai, { font })), 'This byline');
    group('byline-font-all', 'Font of every byline', faces(now.font, (m, font) => setEvery(m, setByline, { font })), 'Every story on every unlocked page');
    group('byline-place', 'Place', [['row', 'Under the headline'], ['column', 'On top of the first column'], ['none', 'Leave it out']].map(([key, label]) => ({ key, label, current: (now.place ?? 'row') === key, edit: (m) => setByline(m, pageId, ai, { place: key }) })));
  }
  if (role === 'body' && article) {
    const { font, ...rest } = spec?.body ?? frame.slot?.textLook ?? {}, now = Object.keys(rest).length ? rest : null, withFont = (body, key) => (body || key ? { ...(body ?? {}), ...(key ? { font: key } : {}) } : null);
    group('body', 'Text setting', BODY_LOOKS.map((l) => ({ key: l.key, label: l.label, current: same(now, l.body), edit: (m) => setBody(m, article.id, withFont(l.body, font)) })), flowOf(model, article.id).length > 1 ? 'Changes every page of this story' : null);
    group('body-font', 'Font', [{ key: 'house', label: 'The design’s own', current: !font, edit: (m) => setBody(m, article.id, withFont(now)) }, ...BODY_FONTS.map((f) => ({ key: f.key, label: f.label, current: font === f.key, edit: (m) => setBody(m, article.id, withFont(now, f.key)) }))], 'Faces with the bold and italic a story needs');
    if (spec) group('columns', 'Columns', [1, 2, 3, 4].map((n) => ({ key: n, label: `${n} column${n > 1 ? 's' : ''}`, current: (spec.columns ?? 3) === n, edit: (m) => setColumns(m, pageId, ai, n) })));
    group('run', 'Length', [1, 2, 3].map((n) => ({ key: n, label: n === 1 ? 'On one page' : `Over ${n} pages`, current: flowOf(model, article.id).length === n, settled: true, edit: (m) => runStory(m, tools, flowOf(m, article.id)[0], article.id, n) })));
    if (spec) {
      const quotes = quoteCandidates(tools.live.storyOf(article).text), own = (spec.blocks ?? []).filter((b) => b.kind !== 'quote'), add = (key, label, q) => ({ key, label, detail: q.text, current: false, edit: (m) => setBlocks(m, pageId, ai, [...own, { kind: 'quote', ...q }]) });
      group('quote', 'Pull quote', [spec.blocks?.length !== own.length ? { key: 'none', label: 'Remove the pull quote', edit: (m) => setBlocks(m, pageId, ai, own) } : null,
        ...quotes.flatMap((text, i) => [add(`mid-${i}`, 'Middle column', { text, col: 1, span: 1, at: 'middle' }), i < 2 ? add(`top-${i}`, 'Top of the last column', { text, col: 2, span: 1, at: 'top', align: 'left', look: 'sans' }) : null, i < 2 ? add(`wide-${i}`, 'Across two columns', { text, col: 1, span: 2, at: 'middle', size: 22, look: 'headline' }) : null, i === 0 ? add('hand', 'Handwritten', { text, col: 1, span: 1, at: 'middle', look: 'hand' }) : null])], 'Words from the story, repeated as a display quote');
    }
  }
  if (role === 'caption' && article) {
    const block = blockOf(spec, frame.photoIndex), now = block?.caption ?? spec?.caption ?? 'house';
    group('caption', 'This photo', CAPTION_LOOKS.map((l) => ({ key: l.key, label: l.label, current: now === l.key, edit: (m) => setCaption(m, pageId, ai, l.key, frame.photoIndex) })));
    group('caption-all', 'Every caption of the story', CAPTION_LOOKS.map((l) => ({ key: l.key, label: l.label, current: (spec?.caption ?? 'house') === l.key && !block?.caption, edit: (m) => setCaption(m, pageId, ai, l.key) })));
  }
  if (role === 'photo' && article && frame.photo) {
    const index = frame.photoIndex, block = blockOf(spec, index), own = photoStyle(template, ai, index, frame.id), put = (key, label, fields, extra = {}) => ({ key, label, current: Object.entries(fields).every(([k, v]) => same(own[k], v)), edit: (m) => setPhoto(m, pageId, ai, index, fields, frame.id), ...extra });
    const used = new Set(model.pages.filter((p) => flowOf(model, article.id).includes(p.id)).flatMap((p) => p.template.slots.filter((s) => s.role === 'photo' && p.articleIds[s.articleIndex ?? 0] === article.id && !s.asset).map((s) => s.photoIndex ?? 0)));
    group('swap', 'Which photo', article.photos.map((p, i) => ({ key: p.id, label: i === index ? 'This photo' : used.has(i) ? 'Change places' : 'Use this one', detail: p.captionText ?? p.caption, photo: p, current: i === index, edit: (m) => swapPhoto(m, pageId, ai, index, i, frame.id) })).concat((article.spare ?? []).map((p) => ({ key: 'add-' + p.id, label: 'Use this one', detail: `${p.captionText ?? p.caption ?? ''} (not chosen for print yet)`.trim(), photo: p, edit: (m) => swapPhoto(editPlacement(m, article.id, { imageChoices: [...choicesOf(m, article.id), { attachmentId: p.id }] }), pageId, ai, index, article.photos.length, frame.id) }))));
    const w = frame.rect[2] - frame.rect[0], h = frame.rect[3] - frame.rect[1], size = frame.size, natural = size ? size.width / size.height : 1.5;
    if (block) {
      const shapes = [['natural', 'Whole photo', natural], ['wide', 'Panorama 21:9', 21 / 9], ['16x9', 'Wide 16:9', 16 / 9], ['3x2', 'Landscape 3:2', 1.5], ['4x3', 'Landscape 4:3', 4 / 3], ['square', 'Square', 1], ['4x5', 'Portrait 4:5', 0.8], ['2x3', 'Portrait 2:3', 2 / 3]];
      group('shape', 'Shape', [put('auto', 'Let the page decide', { aspect: undefined, locked: undefined, fit: undefined }), ...(block.photos && block.kind === 'row' && !block.ragged ? [] : shapes.map(([key, label, aspect]) => put(key, label, { aspect: Math.round(aspect * 1000) / 1000, locked: true, fit: undefined })))]);
    }
    const crops = natural > w / h ? ['left', 'centre', 'right'] : ['top', 'upper', 'centre', 'lower', 'bottom'];
    group('crop', 'Crop', [...((frame.crop ?? 0) > 0.02 ? crops.map((k) => put(k, NAMES[k], { focus: { x: POINTS[k][0], y: POINTS[k][1] }, zoom: undefined, fit: undefined })) : [put('none', 'No crop', { zoom: undefined, focus: undefined })]), ...[1.2, 1.5, 2].flatMap((zoom) => (zoom === 1.5 ? ['left', 'centre', 'right'] : ['centre']).map((k) => put(`z${zoom}${k}`, `${NAMES[k]}, ${zoom}× closer`, { zoom, focus: { x: POINTS[k][0], y: POINTS[k][1] }, fit: undefined }))), put('contain', 'Show all of it in the frame', { fit: 'contain', zoom: undefined, focus: undefined })]);
    group('stroke', 'Border', [['none', 'None', undefined], ['hair', 'Hairline', { weight: 0.5, swatch: '[Black]' }], ['black', 'Black, 1 pt', { weight: 1, swatch: '[Black]' }], ['green', 'Green, 1 pt', { weight: 1, swatch: ink }], ['green-2', 'Green, 2.5 pt', { weight: 2.5, swatch: ink }], ['black-3', 'Black, 3 pt', { weight: 3, swatch: '[Black]' }]].map(([key, label, stroke]) => put(key, label, { stroke })));
    if (block && !block.photos) {
      const others = spec.blocks.filter((b) => b !== block), keep = Object.fromEntries(['focus', 'zoom', 'fit', 'stroke', 'caption', 'aspect', 'locked'].filter((k) => block[k] !== undefined).map((k) => [k, block[k]]));
      const at = (key, label, place) => ({ key, label, current: ['col', 'span', 'at'].every((k) => (k === 'span' && Math.min(block[k] ?? 1, 3) === Math.min(place[k], 3)) || same(block[k], place[k])) && same(block.width, place.width), edit: (m) => setBlocks(m, pageId, ai, [...others, { kind: 'photo', photo: index, ...keep, ...place }]) });
      const columns = ['first', 'middle', 'last'];
      group('place', 'Place and size', [at('foot', 'Across the foot', { col: 0, span: 9, at: 'bottom' }), at('head', 'Across, under the headline', { col: 0, span: 9, at: 'top' }), at('belt', 'Across the middle', { col: 0, span: 9, at: 'middle' }),
        ...['bottom', 'top', 'middle'].flatMap((v) => [0, 1].map((c) => at(`two-${c}-${v}`, `Two columns, ${{ bottom: 'foot', top: 'top', middle: 'middle' }[v]} ${c ? 'right' : 'left'}`, { col: c, span: 2, at: v }))), ...['bottom', 'top', 'middle'].flatMap((v) => [0, 1, 2].map((c) => at(`one-${c}-${v}`, `${columns[c][0].toUpperCase() + columns[c].slice(1)} column, ${{ bottom: 'foot', top: 'top', middle: 'middle' }[v]}`, { col: c, span: 1, at: v }))),
        ...[0.8, 0.6].map((width) => at('narrow-' + width, `${width * 100}% of its columns`, { col: block.col, span: block.span, at: block.at, width }))]);
    }
    if (block?.kind === 'row') group('row', 'Row', [['even', 'One height', { align: undefined, ragged: undefined, gap: undefined }], ['columns', 'One per column, natural heights', { align: 'columns', ragged: true, gap: undefined }], ['gap', 'Set apart', { align: 'columns', ragged: undefined, gap: 40 }], ['close', 'Close together', { align: undefined, ragged: undefined, gap: 4 }], ['shared', 'One caption for all', { shared: true }], ['separate', 'A caption each', { shared: undefined }], ['top', 'Move under the headline', { at: 'top' }], ['bottom', 'Move to the foot', { at: 'bottom' }]].map(([key, label, fields]) => ({ key, label, current: Object.entries(fields).every(([k, v]) => same(block[k], v)), edit: (m) => editTemplate(m, pageId, (t) => merge(blockOf(t.composer.stories[ai], index), fields)) })));
    if (block?.kind === 'stagger') group('row', 'Step', [false, true].map((mirror) => ({ key: String(mirror), label: mirror ? 'Upper photo on the right' : 'Upper photo on the left', current: !!block.mirror === mirror, edit: (m) => editTemplate(m, pageId, (t) => { blockOf(t.composer.stories[ai], index).mirror = mirror; }) })));
    if (spec) group('caption', 'Caption', CAPTION_LOOKS.map((l) => ({ key: l.key, label: l.label, current: (block?.caption ?? spec.caption ?? 'house') === l.key, edit: (m) => setCaption(m, pageId, ai, l.key, index) })));
    group('remove', 'Remove', [spec && block ? { key: 'photo', label: 'Take this photo off the page', edit: (m) => setBlocks(m, pageId, ai, spec.blocks.flatMap((b) => (b !== block ? [b] : b.photos && b.photos.length > 2 ? [{ ...b, photos: b.photos.filter((i) => i !== index) }] : b.photos ? [{ kind: 'photo', photo: b.photos.find((i) => i !== index), col: 1, span: 2, at: b.at ?? 'bottom' }] : []))) } : null]);
  }

  if (cover) {
    const templates = tools.library.templates.filter((t) => t.kind === 'cover' && !t.sourceCover), photoFrame = role === 'photo' && frame.id === 'cover-photo';
    if (!role || photoFrame) {
      group('cover-photo', 'Cover photo', [...model.articles.values()].flatMap((a) => a.photos.map((p) => ({ key: p.id, label: a.title, detail: p.captionText ?? p.caption, photo: p, current: model.cover.photoPath === p.path, edit: (m) => setCover(m, { photoPath: p.path, focus: undefined, zoom: undefined }) })).concat((a.spare ?? []).map((p) => ({ key: 'add-' + p.id, label: a.title, detail: `${p.captionText ?? p.caption ?? ''} (not chosen for print yet)`.trim(), photo: p, edit: (m) => setCover(editPlacement(m, a.id, { imageChoices: [...choicesOf(m, a.id), { attachmentId: p.id }] }), { photoPath: p.path, focus: undefined, zoom: undefined }) })))));
      const put = (key, label, fields) => ({ key, label, current: Object.entries(fields).every(([k, v]) => same(model.cover[k], v)), edit: (m) => setCover(m, fields) });
      if (model.cover.photoPath && model.cover.photoPath !== SAMPLE_COVER) group('cover-crop', 'Crop', [...['centre', 'left', 'right', 'top', 'upper', 'lower', 'bottom'].map((k) => put(k, NAMES[k], { focus: { x: POINTS[k][0], y: POINTS[k][1] }, zoom: undefined, fit: undefined })), ...[1.2, 1.5, 2].map((zoom) => put('z' + zoom, `${zoom}× closer`, { zoom, fit: undefined })), put('contain', 'Show all of it', { fit: 'contain', zoom: undefined })]);
    }
    if (!photoFrame) group('cover-template', 'Cover layouts', templates.map((t) => ({ key: t.id, label: t.name, current: template.id === t.id, edit: (m) => { const c = coverPage(m, tools, pageId, { templateId: t.id, featured: page.articleIds, photo: m.cover.photoPath }); return { ...m, pages: m.pages.map((p) => (p.id === pageId ? c.page : p)), cover: c.cover }; } })));
    const line = role === 'text' && template.slots.find((s) => s.id === frame.id);
    if (line) group('cover-font', 'Font', faces(line.coverFont, (m, font) => setCoverFont(m, tools, pageId, line, font)), line.field === 'featureTitle' || line.cardPart ? 'All of them on the cover, so they match' : null);
    const placed = [...model.articles.values()].filter((a) => flowOf(model, a.id).length), featureIndex = Number.isInteger(frame?.articleIndex) ? frame.articleIndex : null;
    if (featureIndex !== null && role !== 'photo') group('cover-story', `Featured story ${featureIndex + 1}`, placed.map((a) => ({ key: a.id, label: a.title, current: page.articleIds[featureIndex] === a.id, edit: (m) => { const ids = [...page.articleIds], at = ids.indexOf(a.id); if (at >= 0) ids[at] = ids[featureIndex]; ids[featureIndex] = a.id; const list = ids.filter(Boolean); return { ...m, cover: { ...m.cover, articleIds: list }, pages: m.pages.map((p) => (p.id === pageId ? { ...p, articleIds: list } : p)) }; } })));
    return groups;
  }

  if (!role || ['ad', 'piece', 'text', 'folio'].includes(role)) {
    const articles = page.articleIds.map((id) => model.articles.get(id)).filter(Boolean), quote = role === 'text' && frame?.id.startsWith('quote-');
    if (quote && template.composer) {
      const [, n, bi] = frame.id.split('-').map(Number), story = n - 1, blocks = template.composer.stories[story].blocks, b = blocks[bi - 1], put = (key, label, fields) => ({ key, label, current: b && Object.entries(fields).every(([k, v]) => same(b[k], v)), edit: (m) => setBlocks(m, pageId, story, blocks.map((x) => (x === b ? { ...x, ...fields } : x))) });
      if (b) {
        group('quote-look', 'Looks', [['serif', 'Serif italic'], ['sans', 'Sans'], ['headline', 'Headline face'], ['hand', 'Handwritten']].flatMap(([look, label]) => [put(look, label, { look, fill: undefined }), put(look + '-black', label + ', black', { look, fill: '[Black]' })]));
        group('quote-font', 'Font', faces(b.font, (m, font) => setBlocks(m, pageId, story, blocks.map((x) => { if (x !== b) return x; const { font: _old, ...plain } = x; return font ? { ...plain, font } : plain; })), 'As the look sets it'));
        group('quote-size', 'Size', [14, 17, 20, 24, 28].map((size) => put(size, `${size} pt`, { size })));
        group('quote-place', 'Place', [0, 1, 2].flatMap((col) => ['top', 'middle', 'bottom'].map((at) => put(`${col}-${at}`, `Column ${col + 1}, ${at === 'bottom' ? 'foot' : at}`, { col, span: 1, at }))).concat([put('wide', 'Across two columns', { col: 1, span: 2, at: 'middle' })]));
        group('quote-text', 'Words', quoteCandidates(tools.live.storyOf(articles[story]).text).map((text, i) => put('q' + i, text, { text })));
        group('remove', 'Remove', [{ key: 'quote', label: 'Remove the pull quote', edit: (m) => setBlocks(m, pageId, story, blocks.filter((x) => x !== b)) }]);
        return groups;
      }
    }
    // Any inside page can take a section: beside its story, under another section, or on its own.
    const addGroup = () => group('add-section', 'Add a section', sectionChoices(tools.savedSections ?? []).map((c) => ({ key: c.key, label: c.label, detail: c.detail, edit: (m) => addSection(m, tools, pageId, c.make(), { flowOf, startsAt: startsFor(m, tools) }), adds: true })), articles.length ? 'It sets itself beside the story, and the story makes room' : 'It fills the page, or shares it with the sections already here');
    if (articles.length) {
      const chained = articles.some((a) => flowOf(model, a.id).length > 1), first = articles[0], composer = template.composer;
      const base = (i) => { const { blocks, continued, scale, ...rest } = composer?.stories[i] ?? defaultSpec(); return { ...rest, ...(chained && scale ? { scale } : {}) }; };
      if (articles.length === 1) {
        const chain = flowOf(model, first.id), elsewhere = new Set(chain.filter((id) => id !== pageId).flatMap((id) => pageOf(model, id).template.slots.filter((s) => s.role === 'photo' && !s.asset).map((s) => s.photoIndex))), available = photosOf(first).map((_, i) => i).filter((i) => !elsewhere.has(i));
        group('layout', 'Layouts for this story', patternsFor(first, tools.sizeOf, { available }).map((p) => ({ key: p.key, label: p.name, current: composer?.pattern === p.key, edit: (m) => (composer ? setBlocks(m, pageId, 0, clone(p.blocks), p) : usePage(m, pageId, composePage({ live: tools.live, library: tools.library, design: m.design, pageNumber: page.pageNumber, blocks: pageBlocks(m.reservations, page.pageNumber, page.blocks), sizeOf: tools.sizeOf, pattern: p.key, name: p.name, stories: [{ article: first, spec: { ...base(0), blocks: clone(p.blocks) } }] }))) })), 'Drawn for this copy and these photos');
        addGroup();
        if (chain[0] === pageId) group('run', 'Length', [1, 2, 3].map((n) => ({ key: n, label: n === 1 ? 'On one page' : `Over ${n} pages`, current: chain.length === n, settled: true, edit: (m) => runStory(m, tools, pageId, first.id, n) })));
      } else {
        const make = (arrangement, order, key) => ({ key: arrangement.key + key, label: arrangement.name + (key ? ', other order' : ''), current: composer?.arrangement === arrangement.key && !key, edit: (m) => usePage(m, pageId, composePage({ live: tools.live, library: tools.library, design: m.design, pageNumber: page.pageNumber, blocks: pageBlocks(m.reservations, page.pageNumber, page.blocks), sizeOf: tools.sizeOf, pattern: 'shared-' + arrangement.key, name: `${articles.length} stories · ${arrangement.name.toLowerCase()}`, arrangement: arrangement.key, stories: order.map((i) => ({ article: articles[i], spec: { ...base(i), blocks: clone(composer?.stories[i]?.blocks ?? []) } })) })) });
        const forward = articles.map((_, i) => i);
        addGroup();
        if (!chained) group('layout', 'Arrangements', (ARRANGEMENTS[articles.length] ?? []).flatMap((a) => [make(a, forward, ''), make(a, [...forward].reverse(), '-turned')]));
      }
      for (const [design, title] of [[model.design, 'House template library'], ...['ote-2025', 'ote-2024', null].filter((d) => d !== model.design).map((d) => [d, `Library: ${d === null ? 'classic' : d.replace('ote-', 'OTE ')} style`])]) {
        group('library-' + design, title, libraryOptions(model, tools, page, { design }).map((o) => ({ key: o.template.id, label: o.template.name, current: template.id === o.template.id, fits: o.fits, edit: keep((m) => usePage(m, pageId, o)) })), 'Fixed layouts, photos matched to their frames');
      }
    } else {
      const own = tools.library.templates.filter((t) => t.kind === 'ad' || (t.kind === 'custom' && (!t.design || t.design === model.design)));
      addGroup();
      group('pages', 'Ad and feature pages', own.map((t) => ({ key: t.id, label: t.name, current: template.id === t.id, edit: (m) => useLibraryPage(m, tools, pageId, t.id) })));
    }
  }
  return groups;
}

/** Ways to make a story fit, or to fill the space it leaves: tried and ranked, for the warning's button. */
export function fitOptions(model, tools, pageId, articleId) {
  const page = pageOf(model, pageId), ai = page.articleIds.indexOf(articleId), first = pageOf(model, flowOf(model, articleId)[0]);
  const frame = (p, role) => ({ role, articleIndex: p.articleIds.indexOf(articleId), id: '' });
  const groups = [...variantGroups(model, tools, pageId, { role: 'body', articleIndex: ai, id: '' }).filter((g) => ['body', 'run'].includes(g.key)), ...variantGroups(model, tools, pageId).filter((g) => g.key === 'layout'), ...variantGroups(model, tools, first.id, frame(first, 'headline')).filter((g) => g.key === 'head-size')];
  return groups.flatMap((g) => g.items.filter((i) => !i.current).map((i) => ({ ...i, group: g.title })));
}

/** Try an edit: the settled model, its pages, and what changed in words. */
/** What a choice does beyond its own page: stories that leave the issue, and pages that stop fitting. */
function sideEffects(model, next, pages, pageId, tools, quiet) {
  const notes = [];
  for (const [id, article] of model.articles) if (flowOf(model, id).length && !flowOf(next, id).length) notes.push(`Takes “${article.title.length > 32 ? article.title.slice(0, 30) + '…' : article.title}” off the pages`);
  const after = new Set(next.pages.flatMap((p) => sectionsOn(p).map((s) => s.section.id))), gone = quiet ? 0 : model.pages.flatMap(sectionsOn).filter((s) => !after.has(s.section.id)).length;
  if (gone) notes.push(`Takes ${gone === 1 ? 'a section' : `${gone} sections`} off the pages`);
  const errors = (set) => set.warnings.filter((w) => w.level === 'error').length, before = new Map(layoutIssue(model, tools).map((p) => [p.page.id, errors(p)]));
  const harmed = pages.filter((p) => p.page.id !== pageId && errors(p) > (before.get(p.page.id) ?? 0)), worse = harmed.filter((p) => p.page.template.kind !== 'cover').map((p) => p.pageNumber);
  if (harmed.length > worse.length) notes.push('The cover needs another look');
  if (worse.length) notes.push(`Text no longer fits on page ${worse.join(', ')}`);
  return { notes, broken: harmed.length > 0 };
}

export function tryVariant(model, tools, item, pageId, { sources, frameId = null, before = null } = {}) {
  const result = item.edit(model), { model: edited, error, note } = result.model ? result : { model: result, error: null };
  if (error) return { error };
  let next = edited.placements !== model.placements && sources ? withArticles(edited, sources, tools) : edited;
  if (!item.settled) next = settle(next, next.pages.filter((p, i) => p !== model.pages[i] || p.id === pageId).map((p) => p.id), tools);
  const pages = layoutIssue(next, tools), shown = pages.find((p) => p.page.id === pageId), here = consequence(next, pages, pageId, frameId, before), elsewhere = sideEffects(model, next, pages, pageId, tools, item.key?.startsWith('remove:'));
  return { model: next, pages, shown, ok: here.ok && !elsewhere.broken, text: [...(note ? [note] : []), ...elsewhere.notes, ...((note || elsewhere.notes.length) && here.text === 'Fits' ? [] : [here.text])].join(' · ') };
}

/** In words: does the copy still fit, how much is cropped, is the photo sharp enough. */
export function consequence(model, pages, pageId, frameId = null, before = null) {
  const shown = pages.find((p) => p.page.id === pageId), notes = [];
  let ok = true;
  if (shown.page.template.kind !== 'cover') for (const id of shown.page.articleIds) {
    const last = pages.find((p) => p.page.id === flowOf(model, id).at(-1)), s = last?.story[id];
    if (!s) { ok = false; notes.push('No text frame'); continue; }
    if (s.overset) { ok = false; notes.push(`${overLines(s, last, id)} over`); } else if (s.freeLines > 8) notes.push(`${s.freeLines} empty lines`); else if (s.freeLines < 1) notes.push('Only just fits');
  }
  if (shown.frames.some((f) => f.role === 'headline' && f.overset)) { ok = false; notes.push('Headline too long'); }
  const f = frameId && shown.frames.find((x) => x.id === frameId);
  for (const p of f?.role === 'photo' ? [f] : shown.frames.filter((x) => x.role === 'photo' && x.size && !x.slot?.sectionArt)) { if (p.crop > 0.12) notes.push(`${Math.round(p.crop * 100)}% cropped`); if (p.soft) notes.push(`${p.ppi} ppi`); }
  if (shown.frames.some((x) => x.section && x.over != null)) notes.unshift('Section too long');
  const hard = shown.warnings.filter((w) => w.level === 'error' && !/^“.*” still has sample wording/.test(w.text)).length;
  if (hard) ok = false;
  return { ok, text: [...new Set(notes)].slice(0, 3).join(' · ') || (before && ok ? 'Fits' : ok ? 'Fits' : 'Needs attention') };
}
export { draftContext, editPlacement };
