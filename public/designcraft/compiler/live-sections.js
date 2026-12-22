// Editing sections on the issue model: add one beside a story or on a page of its own, change its
// words, layout, look, type and width, and keep it when the page around it is laid out again.
// A section is found by its frame: `section-<story>-<block>` on a story page, `section-<n>` on a page of sections.
import { composePage, composeSections, sectionPagesFor } from './layout-composer.js';
import { patternsFor } from './layout-patterns.js';
import { pageBlocks } from './reservations.js';
import { SECTION_KINDS, SECTION_LAYOUTS, SECTION_LOOKS, SECTION_TYPES, kindOf } from './section-kinds.js';
import { TEXT_ROLES, layoutCode, layoutsFor, newSection, printLayout, readEntries, readLayout, sectionFields, sectionWords, solveSection } from './sections.js';
import { BUBBLES, PRINTED_PORTRAITS, SECTION_ART } from './section-art.js';
import { FONT_CHOICES } from './type-choices.js';

const clone = (v) => structuredClone(v), pageOf = (model, id) => model.pages.find((p) => p.id === id);
export const isSectionPage = (page) => Boolean(page?.template?.sections);

/** Where a section lives, from its frame id: {story, block} or {index}. */
export function sectionAt(page, frameId) {
  const m = /^section-(\d+)(?:-(\d+))?(?:-(?:photo|art|over)-\d+)?$/.exec(frameId ?? '');
  if (!m) return null;
  if (isSectionPage(page)) { const index = Number(m[1]) - 1, section = page.template.sections.list[index]; return section ? { index, section } : null; }
  const story = Number(m[1]) - 1, block = Number(m[2]) - 1, found = page.template.composer?.stories[story]?.blocks?.[block];
  return found?.kind === 'section' ? { story, block, section: found.section, place: found } : null;
}
export const sectionsOn = (page) => (isSectionPage(page) ? page.template.sections.list.map((section, index) => ({ index, section, frameId: `section-${index + 1}` })) : (page.template.composer?.stories ?? []).flatMap((s, story) => (s.blocks ?? []).flatMap((b, block) => (b.kind === 'section' ? [{ story, block, section: b.section, place: b, frameId: `section-${story + 1}-${block + 1}` }] : []))));

const write = (model, pageId, fn) => ({ ...model, pages: model.pages.map((p) => { if (p.id !== pageId) return p; const template = clone(p.template); fn(template); return { ...p, template, baseTemplate: template }; }) });
/** Change a section. `fields` are merged; undefined removes a setting. Any new words clear the sample mark. */
export function setSection(model, pageId, frameId, fields) {
  const at = sectionAt(pageOf(model, pageId), frameId); if (!at) return model;
  return write(model, pageId, (t) => {
    const section = at.index !== undefined ? t.sections.list[at.index] : t.composer.stories[at.story].blocks[at.block].section;
    for (const [k, v] of Object.entries(fields)) if (v === undefined) delete section[k]; else section[k] = clone(v);
    if ('content' in fields) delete section.starter;
  });
}
export const setContent = (model, pageId, frameId, fn) => { const at = sectionAt(pageOf(model, pageId), frameId); if (!at) return model; const content = clone(at.section.content); fn(content); return setSection(model, pageId, frameId, { content }); };
/** Column, span and height of a section beside a story. */
export const placeSection = (model, pageId, frameId, place) => { const at = sectionAt(pageOf(model, pageId), frameId); return at?.place ? write(model, pageId, (t) => { Object.assign(t.composer.stories[at.story].blocks[at.block], place); }) : model; };
export const arrangeSections = (model, pageId, arrangement, list) => write(model, pageId, (t) => { t.sections = { arrangement: arrangement ?? t.sections.arrangement, list: list ?? t.sections.list }; });

export function removeSection(model, pageId, frameId, openPage) {
  const page = pageOf(model, pageId), at = sectionAt(page, frameId); if (!at) return model;
  if (at.index === undefined) return write(model, pageId, (t) => { t.composer.stories[at.story].blocks.splice(at.block, 1); });
  if (page.template.sections.list.length === 1) return { ...model, pages: model.pages.map((p) => (p.id === pageId ? openPage(model, p) : p)) };
  return write(model, pageId, (t) => { t.sections.list.splice(at.index, 1); });
}

const composeFor = (model, tools, page, stories, composer) => composePage({ live: tools.live, library: tools.library, design: page.template.design ?? model.design ?? null, pageNumber: page.pageNumber, blocks: pageBlocks(model.reservations, page.pageNumber, page.blocks), sizeOf: tools.sizeOf, pattern: composer.pattern, name: page.template.name, arrangement: composer.arrangement, stories });
/** The places a new section is tried in, best first: at the end of the story, then where it blocks least. */
const PLACES = [{ col: 2, span: 1, at: 'bottom' }, { col: 0, span: 9, at: 'bottom' }, { col: 1, span: 2, at: 'bottom' }, { col: 2, span: 1, at: 'top' }, { col: 0, span: 1, at: 'bottom' }];

/**
 * Add a section to a page. An open page or a page of sections takes it whole; on a story page the
 * story makes room, and the first place that leaves its text fitting is used.
 */
export function addSection(model, tools, pageId, section, { flowOf, startsAt } = {}) {
  const page = pageOf(model, pageId), articles = page.articleIds.map((id) => model.articles.get(id)).filter(Boolean);
  if (page.template.kind === 'cover') return { model, error: 'Sections go on inside pages.' };
  if (!articles.length) {
    const keep = isSectionPage(page) ? page.template.sections : { arrangement: 'stack', list: [] }, list = [...keep.list, section];
    if (list.length > 8) return { model, error: 'A page holds up to eight sections.' };
    return { model: useSections(model, tools, pageId, list, keep.arrangement), error: null, frameId: `section-${list.length}` };
  }
  let composer = page.template.composer;
  // A fixed library layout cannot make room, so the page is drawn again for its stories first.
  if (!composer) composer = { pattern: 'text', ...(articles.length > 1 ? { arrangement: 'stack' } : {}), stories: articles.map((a) => { const p = patternsFor(a, tools.sizeOf, { maximum: 2 })[0]; return { headline: {}, byline: { place: 'row' }, blocks: clone(p?.blocks ?? []) }; }) };
  const story = articles.length - 1, chain = flowOf(model, articles[story].id), at = chain.indexOf(pageId);
  const stories = (blocks) => articles.map((article, i) => { const run = flowOf(model, article.id), k = run.indexOf(pageId), { continued, ...spec } = clone(composer.stories[i]); return { article, spec: i === story ? { ...spec, blocks } : spec, scale: spec.scale, continued: k > 0, more: k < run.length - 1, start: k > 0 ? startsAt?.(pageId, article.id) ?? { done: true } : null }; });
  const before = composer.stories[story].blocks ?? [];
  let best = null;
  for (const place of PLACES) {
    const made = composeFor(model, tools, page, stories([...before, { kind: 'section', section, ...place }]), composer); if (!made.template) continue;
    const cost = made.problems?.length ? 1e6 : at < chain.length - 1 ? 0 : made.stories[story].overset;
    if (!best || cost < best.cost) best = { cost, made };
    if (made.fits || cost === 0) break;
  }
  if (!best) return { model, error: 'There is no room for a section on this page.' };
  const template = { ...best.made.template, id: page.template.composer ? page.template.id : best.made.template.id };
  return { model: { ...model, pages: model.pages.map((p) => (p.id === pageId ? { ...p, template, baseTemplate: template, templateId: template.id } : p)) }, error: null, frameId: `section-${story + 1}-${before.length + 1}` };
}

/** Make a page of these sections. Used by the edits above and whenever such a page is settled. */
export function useSections(model, tools, pageId, list, arrangement = 'stack') {
  const page = pageOf(model, pageId), blocks = pageBlocks(model.reservations, page.pageNumber, page.blocks), possible = sectionPagesFor(list.length).some((a) => a.key === arrangement) ? arrangement : 'stack';
  const { template } = composeSections({ live: tools.live, library: tools.library, design: isSectionPage(page) ? page.template.design ?? null : model.design, pageNumber: page.pageNumber, blocks, sharedFields: page.sharedFields, sections: list, arrangement: possible });
  const made = template ?? { ...page.template, sections: { arrangement: possible, list } }, { open, ...rest } = page;
  return { ...model, pages: model.pages.map((p) => (p.id === pageId ? { ...rest, templateId: made.id, template: made, baseTemplate: made, articleIds: [], blocks, sharedFields: page.sharedFields ?? {}, controls: { 'page-number': String(page.pageNumber) } } : p)) };
}

/** Sections written beside stories. A new layout for the story must not lose them. */
export const storySections = (model) => model.pages.flatMap((page) => sectionsOn(page).filter((s) => s.place).map((s) => ({ articleId: page.articleIds[s.story], pageId: page.id, place: s.place })));
/** Put back, on the last page of its story, any section a new layout left out. Returns the model and the ones with no story to go to. */
export function carrySections(before, after, flowOf, wanted = () => true) {
  const here = new Set(after.pages.flatMap((p) => sectionsOn(p).map((s) => s.section.id))), lost = [], touched = new Set();
  let next = after;
  for (const { articleId, pageId, place } of storySections(before)) {
    if (here.has(place.section.id) || !wanted(place.section)) continue;
    const run = flowOf(next, articleId), target = [next.pages.find((p) => p.id === pageId && run.includes(p.id)), ...run.map((id) => pageOf(next, id)).reverse()].find((p) => p?.template.composer);
    if (!target) { lost.push(place.section); continue; }
    const ai = target.articleIds.indexOf(articleId);
    next = write(next, target.id, (t) => { (t.composer.stories[ai].blocks ??= []).push(clone(place)); });
    touched.add(target.id);
  }
  return { model: next, lost, touched: [...touched] };
}

/** Move the entries that do not fit to a new section on another page. */
export function splitSection(model, tools, pageId, frameId, target) {
  const page = pageOf(model, pageId), at = sectionAt(page, frameId), items = at?.section.content.items ?? [];
  if (items.length < 2) return { model, error: 'There is only one entry, so there is nothing to divide.' };
  const slot = page.template.slots.find((s) => s.id === frameId), width = slot.rect[2] - slot.rect[0], height = slot.rect[3] - slot.rect[1] + (slot.drawn.over ? 0 : 0.5), ctx = { live: tools.live, library: tools.library, design: page.template.design ?? null, template: page.template, markdownit: tools.live.markdownit };
  let keep = Math.ceil(items.length / 2);
  if (slot.drawn.over !== undefined) {
    let lo = 1, hi = items.length - 1;
    while (lo < hi) { const mid = Math.ceil((lo + hi) / 2); if (solveSection(ctx, { ...at.section, content: { ...at.section.content, items: items.slice(0, mid) } }, width, { height }).ok) lo = mid; else hi = mid - 1; }
    keep = lo;
  }
  const { closing, ...top } = at.section.content, kept = Object.fromEntries(['name', 'sign', 'photo'].filter((k) => top[k]).map((k) => [k, top[k]])), rest = { ...clone(at.section), id: newSection('custom').id, content: { heading: `${top.heading ?? ''} (continued)`.trim(), ...kept, ...(closing ? { closing } : {}), items: clone(items.slice(keep)) } };
  const first = setSection(model, pageId, frameId, { content: { ...top, items: items.slice(0, keep) } });
  return { model: useSections(first, tools, target.id, [...(isSectionPage(target) ? target.template.sections.list : []), rest], isSectionPage(target) ? target.template.sections.arrangement : 'stack'), error: null };
}

const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
const SIZES = [[undefined, 'Let the space decide'], [0.88, 'Smallest'], [0.94, 'Smaller'], [1, 'Normal'], [1.1, 'Larger'], [1.24, 'Large'], [1.45, 'Poster']];
const COLUMN = ['First', 'Second', 'Last'], FOOT = { top: 'top', middle: 'middle', bottom: 'foot' };

/** The choices for a selected section. */
export function sectionGroups(model, tools, pageId, frameId, group, { openPage, isProtected }) {
  const page = pageOf(model, pageId), at = sectionAt(page, frameId); if (!at) return;
  const { section } = at, kind = kindOf(section.kind), put = (key, label, fields, extra = {}) => ({ key, label, current: Object.entries(fields).every(([k, v]) => same(section[k], v)), edit: (m) => setSection(m, pageId, frameId, fields), ...extra });
  const drawn = page.template.slots.find((s) => s.id === frameId)?.drawn;
  group('section-layout', 'Layouts', [put('auto', drawn && !section.code && (section.layout ?? 'auto') === 'auto' ? `Best for the space: ${(SECTION_LAYOUTS[drawn.layout]?.label ?? '').toLowerCase()}` : 'Best for the space', { layout: 'auto', code: undefined }), ...(section.code ? [{ key: 'code', label: 'Your code', current: true, edit: (m) => m }] : []), ...[...layoutsFor(section), ...Object.keys(SECTION_LAYOUTS).filter((k) => kind.key === 'custom' && !kind.layouts.includes(k) && !['callout', 'callout-row'].includes(k))].map((key) => put(key, SECTION_LAYOUTS[key].label, { layout: key, code: undefined }, { detail: SECTION_LAYOUTS[key].about }))], 'Each one adapts to the width and to what you write');
  group('section-look', 'Looks', SECTION_LOOKS.map((l) => put(l.key, l.label, { look: l.key })));
  group('section-type', 'Type', SECTION_TYPES.map((t) => put(t.key, t.label, { type: t.key })));
  if (at.place) {
    const { place } = at, count = Math.min(3, page.template.composer.stories[at.story].columns ?? 3), where = (key, label, to) => ({ key, label, current: ['col', 'span', 'at'].every((k) => (k === 'span' ? Math.min(place.span ?? 1, count) === Math.min(to.span, count) : same(place[k], to[k]))), edit: (m) => placeSection(m, pageId, frameId, to) });
    group('section-place', 'Width and place', [...['bottom', 'top', 'middle'].map((v) => where(`full-${v}`, `Across the page, ${FOOT[v]}`, { col: 0, span: 9, at: v })), ...['bottom', 'top', 'middle'].flatMap((v) => (count > 2 ? [1, 0] : []).map((c) => where(`two-${c}-${v}`, `Two columns, ${FOOT[v]} ${c ? 'right' : 'left'}`, { col: c, span: 2, at: v }))), ...['bottom', 'top', 'middle'].flatMap((v) => [2, 1, 0].filter((c) => c < count).map((c) => where(`one-${c}-${v}`, `${c === count - 1 ? 'Last' : COLUMN[c]} column, ${FOOT[v]}`, { col: c, span: 1, at: v })))], 'The section sets itself again at each width, and the story runs round it');
    group('section-move', 'Give it a page', model.pages.filter((p) => p.id !== pageId && p.template.kind !== 'cover' && !p.articleIds.length && !isProtected(model, p) && (p.open || isSectionPage(p))).map((p) => ({ key: p.id, label: `Page ${p.pageNumber}`, edit: (m) => useSections(removeSection(m, pageId, frameId, openPage), tools, p.id, [...(isSectionPage(p) ? p.template.sections.list : []), clone(section)], isSectionPage(p) ? p.template.sections.arrangement : 'stack') })));
  } else {
    const { list, arrangement } = page.template.sections;
    if (list.length > 1) {
      group('section-page', 'Arrangements', sectionPagesFor(list.length).map((a) => ({ key: a.key, label: a.name, current: arrangement === a.key, edit: (m) => arrangeSections(m, pageId, a.key) })));
      const swap = (to) => { const next = clone(list); [next[at.index], next[to]] = [next[to], next[at.index]]; return next; };
      group('section-order', 'Order', [at.index > 0 && { key: 'up', label: 'Move earlier', edit: (m) => arrangeSections(m, pageId, null, swap(at.index - 1)) }, at.index < list.length - 1 && { key: 'down', label: 'Move later', edit: (m) => arrangeSections(m, pageId, null, swap(at.index + 1)) }]);
    }
  }
  group('section-depth', 'Space to fill', [[undefined, at.place ? 'What the story leaves' : 'All of its space'], ...(at.place ? [['words', 'Only what its words need']] : []), [0.25, 'A quarter of the page'], [1 / 3, 'A third'], [0.5, 'Half'], [2 / 3, 'Two thirds'], ...(at.place ? [[1, 'The whole depth']] : [])].map(([depth, label]) => put(String(depth ?? 'auto').slice(0, 4), label, { depth })), 'Type, artwork and arrangement grow or shrink to fill it, however many entries there are');
  group('section-size', 'Size', SIZES.map(([size, label]) => put(size ?? 'auto', label, { size })));
  group('section-columns', 'Columns', [undefined, 1, 2, 3, 4].map((columns) => put(columns ?? 'auto', columns ? `${columns} column${columns > 1 ? 's' : ''}` : 'As many as fit', { columns })), 'For layouts that run in columns');
  group('section-heading', 'Heading', [put('left', 'Left', { headingAlign: undefined, headingInk: undefined }), put('centre', 'Centred', { headingAlign: 'center' }), put('right', 'Right', { headingAlign: 'right' }), put('colour', 'In the accent colour', { headingInk: 'accent' }), ...[18, 24, 32, 44, 60].map((headingSize) => put('h' + headingSize, `${headingSize} pt`, { headingSize })), put('hauto', 'Largest that fits', { headingSize: undefined })]);
  group('section-accent', 'Accent', [put('green', 'Green', { accent: undefined }), put('black', 'Black', { accent: 'black' })]);
  const targets = model.pages.filter((p) => p.id !== pageId && p.template.kind !== 'cover' && !p.articleIds.length && !isProtected(model, p) && (p.open || isSectionPage(p)));
  if ((section.content.items ?? []).length > 1) group('section-split', 'Continue on another page', targets.map((p) => ({ key: p.id, label: `Rest on page ${p.pageNumber}`, detail: drawn?.over !== undefined ? 'Keeps what fits here' : 'Half here, half there', edit: (m) => splitSection(m, tools, pageId, frameId, pageOf(m, p.id)) })));
  group('remove', 'Remove', [{ key: 'section', label: 'Take this section off the page', edit: (m) => removeSection(m, pageId, frameId, openPage) }]);
}

/** Every kind of section as something to add to this page, with any the paper has saved first. */
export const sectionChoices = (saved = []) => [...saved.map((s) => ({ key: 'saved-' + s.id, label: s.name, detail: 'Saved section', make: () => newSection(s.section.kind, { ...clone(s.section), id: newSection('custom').id, starter: true }) })), ...SECTION_KINDS.map((k) => ({ key: k.key, label: k.label, detail: k.about, make: () => newSection(k.key) }))];
export { BUBBLES, FONT_CHOICES, PRINTED_PORTRAITS, SECTION_ART, SECTION_KINDS, SECTION_LAYOUTS, TEXT_ROLES, kindOf, printLayout, readEntries, readLayout, layoutCode, newSection, sectionFields, sectionWords };
