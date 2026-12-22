// The whole issue as one editable model: draft it from the stories, edit any part, and keep every
// page that an edit touches set again. The model is immutable; edits return a new one, so undo is
// just the previous value. `toRecipe` writes the ordinary planner recipe the server composes.
import { reservationAsset, attachBlocks, contentBoxOf, pageBlocks } from './reservations.js';
import { composePage, photoOutcome, photosOf, usableArea } from './layout-composer.js';
import { ARRANGEMENTS, defaultSpec, patternsFor } from './layout-patterns.js';
import { assignPhotos } from './photo-fit.js';
import { carrySections, isSectionPage, sectionsOn } from './live-sections.js';
import { PRINTED_PORTRAITS } from './section-art.js';
import { kindOf } from './section-kinds.js';
import { composeSections } from './layout-composer.js';

const clone = (v) => structuredClone(v);
const segment = (value) => encodeURIComponent(value).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
const fileUrl = (path) => '/api/files/' + path.split('/').map(encodeURIComponent).join('/');
const TIGHTER = [{ size: 9.7, leading: 11.6, indent: 4.5, gap: 0 }, { size: 9.1, leading: 11, indent: 4.5, gap: 0 }];
const COVER_CLASSIC = 'cover-framed-list-border';

/** The words and pictures as they will print: placement choices over the article's own record. */
export function printArticles(sources, placements, mediaOverrides = [], photoFields) {
  return sources.map((source) => {
    const placement = placements.find((p) => p.articleId === source.id), choices = placement?.imageChoices;
    const usable = (source.attachments ?? []).filter((a) => ['photo', 'graphic'].includes(a.attachmentType));
    const chosen = Array.isArray(choices)
      ? choices.map((c) => usable.find((a) => a.id === (typeof c === 'string' ? c : c.attachmentId))).filter(Boolean)
      : usable.filter((a) => a.includeInExport !== false).sort((a, b) => (a.photoNumber ?? 1e9) - (b.photoNumber ?? 1e9) || a.id.localeCompare(b.id));
    const printed = (a) => {
        const choice = (choices ?? []).find((c) => typeof c !== 'string' && c.attachmentId === a.id), extension = /\.([a-zA-Z0-9]{1,10})$/.exec(a.originalFileName)?.[1]?.toLowerCase() ?? 'bin';
        const path = `media/${segment(source.id)}/${segment(a.id)}.${extension}`, override = mediaOverrides.find((o) => o.articleId === source.id && (o.photoId === a.id || o.path === path)) ?? {};
        return {
          id: a.id, path, url: fileUrl(a.filePath), name: a.originalFileName, ...photoFields(choice?.caption ?? a.caption ?? '', choice?.credit, ' · '), rawCaption: choice?.caption ?? a.caption ?? '', rawCredit: choice?.credit ?? '',
          ...(override.focus ? { focus: override.focus } : {}), ...(override.fit ? { fit: override.fit } : {}), ...(override.zoom ? { zoom: override.zoom } : {}),
          ...(choice?.focus ? { focus: choice.focus } : {}), ...(choice?.fit ? { fit: choice.fit } : {}),
        };
    };
    // `spare`: attached photos not chosen for print. They are offered, never used unasked.
    return { id: source.id, title: placement?.printHeadline || source.title, body: source.content ?? '', author: source.displayAuthor, photos: chosen.map(printed), spare: usable.filter((a) => !chosen.includes(a)).map(printed) };
  });
}

/**
 * Build the model from a saved studio state. `tools`: {live, library, sizeOf, photoFields}.
 * `sources` are the studio view's articles; excluded stories stay out.
 */
export function openIssue({ state, sources, info = {}, tools }) {
  const recipe = state.plannerState ?? {}, plan = recipe.issueBundle?.layoutPlan ?? {};
  const placements = clone(state.placements), overrides = recipe.mediaOverrides ?? [];
  return withArticles({
    design: state.houseStyle === 'classic' ? null : state.houseStyle, pageBudget: state.pageBudget, info, placements, reservations: clone(state.reservations),
    locked: state.pages.filter((p) => p.locked).map((p) => p.id), pages: clone(recipe.savedPages ?? []), flows: clone(plan.articleFlows ?? {}), cover: clone(plan.cover ?? {}),
    overrides: clone(overrides), notes: [], unplaced: clone(recipe.unplaced ?? []),
  }, sources, tools);
}
export const withArticles = (model, sources, tools) => ({ ...model, articles: new Map(printArticles(sources.filter((s) => model.placements.find((p) => p.articleId === s.id)?.included !== false), model.placements, model.overrides, tools.photoFields).map((a) => [a.id, a])) });

/** A story's print photos as an explicit list, so one can be added or changed. */
export const choicesOf = (model, articleId) => {
  const saved = model.placements.find((p) => p.articleId === articleId)?.imageChoices;
  return Array.isArray(saved) ? saved.map((c) => (typeof c === 'string' ? { attachmentId: c } : { ...c })) : (model.articles.get(articleId)?.photos ?? []).map((p) => ({ attachmentId: p.id, caption: p.rawCaption, ...(p.rawCredit ? { credit: p.rawCredit } : {}) }));
};

/**
 * Stories that are on no page yet have nothing to protect: a draft uses their current text, and the
 * attached photos when none were ever chosen (photos are often added after the story joins an issue).
 */
export function freshenUnplaced(model, sources, tools) {
  const placed = new Set(model.pages.filter((p) => p.template.kind !== 'cover').flatMap((p) => p.articleIds)), notes = [];
  let photos = 0;
  const placements = model.placements.map((p) => {
    if (placed.has(p.articleId) || p.locked) return p;
    const source = sources.find((s) => s.id === p.articleId), next = { ...p };
    if (p.stale) { next.sourceRevision = p.currentSourceRevision; next.stale = false; }
    if (Array.isArray(p.imageChoices) && !p.imageChoices.length) {
      const list = (source?.attachments ?? []).filter((a) => ['photo', 'graphic'].includes(a.attachmentType) && a.includeInExport !== false).sort((a, b) => (a.photoNumber ?? 1e9) - (b.photoNumber ?? 1e9));
      photos += list.length;
      if (list.length) next.imageChoices = list.map((a) => ({ attachmentId: a.id }));
    }
    return next;
  });
  if (photos) notes.push(`${photos} attached photo${photos === 1 ? '' : 's'} had not been chosen for print and ${photos === 1 ? 'was' : 'were'} included.`);
  return { model: withArticles({ ...model, placements }, sources, tools), notes };
}

export const isProtected = (model, page) => page.mode === 'preserve' || !!page.template.source || model.locked.includes(page.id) || (page.template.kind !== 'cover' && page.articleIds.some((id) => model.placements.find((p) => p.articleId === id)?.locked));
export const flowOf = (model, articleId) => model.flows[articleId]?.pageIds ?? model.pages.filter((p) => p.template.kind !== 'cover' && p.articleIds.includes(articleId)).map((p) => p.id);
const pageArticles = (model, page) => page.articleIds.map((id) => model.articles.get(id)).filter(Boolean);
const issueRecord = (model) => ({ issue: model.info, articles: [...model.articles.values()], layoutPlan: { cover: { ...model.cover, ...Object.fromEntries(['volume', 'number', 'date', 'year'].filter((k) => model.info[k] != null).map((k) => [k, model.info[k]])) }, articleFlows: model.flows, pages: model.pages.map((p) => ({ id: p.id, pageNumber: p.pageNumber, templateId: p.template.id, kind: p.template.kind, articleIds: p.articleIds })) } });

/** Where every story stands before each page, and each page's setting. Unchanged pages come from the cache. */
const settings = new WeakMap();
export function layoutIssue(model, tools, { paint = true } = {}) {
  const ends = {}, out = [], issue = issueRecord(model), first = {};
  for (const page of model.pages) if (page.template.kind !== 'cover') for (const id of page.articleIds) first[id] ??= page.pageNumber;
  for (const page of model.pages) {
    const cover = page.template.kind === 'cover', articles = pageArticles(model, page);
    const starts = cover ? {} : Object.fromEntries(articles.filter((a) => a.id in ends).map((a) => [a.id, ends[a.id] ?? { done: true }]));
    const key = JSON.stringify([page.pageNumber, paint, starts, cover ? [model.cover, model.info, articles.map((a) => first[a.id])] : model.info.date]);
    let known = settings.get(page.template);
    const same = known?.key === key && known.articles.length === articles.length && known.articles.every((a, i) => a === articles[i]);
    if (!same) {
      const set = tools.live.layoutPage({ template: page.template, articles, issue, pageNumber: page.pageNumber, starts, sizeOf: tools.sizeOf, references: cover ? first : undefined, paint });
      // A cover or section photo is an issue file; show it from the article it came from.
      for (const f of set.frames) if (f.role === 'photo' && (cover || f.slot?.sectionPhoto) && f.path?.startsWith('media/')) {
        const photo = [...model.articles.values()].flatMap((a) => a.photos).find((p) => p.path === f.path), size = photo && tools.sizeOf(photo);
        f.photo = photo ?? null;
        if (size) { f.size = size; const w = f.rect[2] - f.rect[0], h = f.rect[3] - f.rect[1]; f.ppi = Math.round(72 / (Math.max(w / size.width, h / size.height) * f.zoom)); f.soft = f.ppi < 150; }
      }
      if (cover) for (const f of set.frames) if (f.role === 'photo' && f.path === SAMPLE_COVER) f.assetRoot = 'library';
      known = { key, articles, set }; settings.set(page.template, known);
    }
    if (!cover) for (const a of articles) if (known.set.story[a.id]) ends[a.id] = known.set.story[a.id].end;
    out.push({ page, ...known.set, more: cover ? [] : page.articleIds.filter((id) => flowOf(model, id).at(-1) !== page.id), warnings: pageWarnings(model, page, known.set, starts) });
  }
  return out;
}

function pageWarnings(model, page, set, starts) {
  const out = [], add = (level, text, frame, fix) => out.push({ level, text, frame, fix });
  if (page.open) add('todo', 'Open page: nothing is planned here yet');
  if (page.template.kind !== 'cover') for (const id of page.articleIds) {
    const s = set.story[id], pages = flowOf(model, id), last = pages.at(-1) === page.id, title = model.articles.get(id)?.title ?? 'A removed story', body = set.frames.find((f) => f.role === 'body' && f.articleId === id);
    if (!model.articles.has(id)) { add('error', 'A story on this page has left the issue'); continue; }
    if (!s) { add('error', `“${title}” has no text frame here`); continue; }
    if (s.error) add('error', `“${title}”: ${s.error}`, body?.id);
    if (last && s.overset) add('error', `${overLines(s, set, id)} of “${title}” ${overLines(s, set, id) === '1 line' ? 'does' : 'do'} not fit`, body?.id, 'fit');
    else if (last && s.freeLines < 1 && !s.overset) add('check', `“${title}” only just fits. The final check decides`, body?.id, 'fit');
    if (last && s.freeLines > 12) add('look', `${s.freeLines} empty lines after “${title}”`, body?.id, 'fit');
    if (starts[id]?.done === true) add('error', `“${title}” already ends on an earlier page`, body?.id);
    else if (!last && !s.overset) add('error', `“${title}” ends here, so its next page has no text`, body?.id);
  }
  if (page.template.kind !== 'cover') for (const id of page.articleIds) {
    const pages = flowOf(model, id); if (pages.at(-1) !== page.id || !model.articles.has(id)) continue;
    const used = new Set(model.pages.filter((p) => pages.includes(p.id)).flatMap((p) => p.template.slots.filter((s) => s.role === 'photo' && !s.asset && s.enabled !== false && p.articleIds[s.articleIndex ?? 0] === id).map((s) => s.photoIndex ?? 0)));
    const left = model.articles.get(id).photos.length - used.size;
    if (left > 0) add('look', `${left} photo${left === 1 ? '' : 's'} of “${model.articles.get(id).title}” ${left === 1 ? 'is' : 'are'} not used`, null, 'photos');
  }
  if (page.template.kind === 'story' && page.articleIds.length < (page.template.storyCount ?? 1)) add('error', page.articleIds.length ? 'A story was taken off this page. Choose a new layout' : 'This page has a story’s layout but no story');
  if (page.template.kind === 'cover' && !page.template.sourceCover) page.articleIds.forEach((id, i) => {
    if (!model.articles.has(id) || !flowOf(model, id).length) add('error', `Featured story ${i + 1}, “${model.articles.get(id)?.title ?? 'a removed story'}”, is on no page inside. Choose another`, set.frames.find((f) => f.role !== 'photo' && f.articleIndex === i && f.slot?.field === 'featureTitle')?.id, 'cover-story');
  });
  const front = page.template.kind === 'cover' && !page.template.sourceCover && set.frames.find((f) => f.id === 'cover-photo');
  if (front && front.path === SAMPLE_COVER) add('error', 'The cover shows a sample photo from an earlier issue. Choose a photo', front.id);
  else if (front && !front.path) add('error', 'The cover has no photo', front.id);
  else if (front && front.path.startsWith('media/') && !front.photo) add('error', 'The cover photo is no longer chosen for print. Choose a photo', front.id);
  if (page.template.starter) add('error', 'This page still has sample wording. Write its copy', set.frames.find((f) => f.role === 'piece')?.id);
  if (page.template.source && set.frames.some((f) => f.role === 'piece' && f.path)) add('look', 'This page uses artwork from an earlier issue. Check its date and page number', set.frames.find((f) => f.role === 'piece')?.id);
  if (page.template.sections?.noRoom) add('error', 'A booking leaves no room for the sections on this page. Move one of them');
  for (const { section, frameId } of sectionsOn(page)) {
    const f = set.frames.find((x) => x.id === frameId), name = (section.content.heading || kindOf(section.kind).label).slice(0, 40);
    if (!f) { if (!page.template.sections?.noRoom) add('error', `There is no room for the section “${name}”`); continue; }
    if (f.problem) add('error', `The layout code of “${name}” has a mistake: ${f.problem}`, frameId, 'code');
    else if (f.over != null || f.overset || set.frames.some((o) => o.slot?.sectionLayer === frameId && o.overset)) add('error', `“${name}” is too long for its space`, frameId, 'section');
    if (section.starter) add('error', `“${name}” still has sample wording. Write its copy`, frameId);
    for (const p of set.frames) if (p.slot?.sectionPhoto && p.id.startsWith(frameId + '-photo-') && p.path?.startsWith('media/') && !p.photo) add('error', `A photo in “${name}” is no longer chosen for print`, frameId);
    // A bundled portrait shows whoever held the office when it was printed.
    const old = set.frames.find((p) => p.slot?.sectionPhoto === frameId && p.assetRoot === 'library' && PRINTED_PORTRAITS[p.path]);
    if (old) add('look', `“${name}” shows the portrait printed in ${PRINTED_PORTRAITS[old.path].printed}. Check that this person gave the answers`, frameId);
  }
  for (const f of set.frames) {
    if (f.section || f.slot?.sectionArt) continue;
    if (f.role === 'text' && f.overset && page.template.kind === 'cover') add('error', 'Some cover text does not fit', f.id);
    if (f.structured && f.overset) add('error', 'This text does not fit its space', f.id);
    if (f.role === 'headline' && f.overset) add('error', 'The headline does not fit its frame', f.id);
    if (f.role === 'caption' && f.overset) add('error', 'A caption does not fit its frame', f.id);
    if (f.role === 'photo' && f.soft) add('look', `A photo prints at ${f.ppi} ppi and may look soft`, f.id);
    if (f.role === 'photo' && !f.path && f.articleId) add('error', 'This frame has no photo', f.id);
    if (f.crop > 0.35) add('look', `${Math.round(f.crop * 100)}% of a photo is cropped away`, f.id);
  }
  return out;
}
export function overLines(s, set, id) { const f = set.frames.find((x) => x.role === 'body' && x.articleId === id), width = f ? (f.rect[2] - f.rect[0]) / (f.slot.columns ?? 1) : 200, n = Math.max(1, Math.ceil(s.overset / Math.max(8, width / (s.type.size * 0.47)))); return `${n} line${n === 1 ? '' : 's'}`; }

/** Pages as the planner stores them. Both templates are the finished one: nothing re-derives it. */
export function pageEntry(model, { id, pageNumber, template, articleIds, blocks, sharedFields = {}, ...rest }) {
  return { ...rest, id, pageNumber, templateId: template.id, articleIds, mode: 'replace', template, baseTemplate: template, blocks, sharedFields, controls: { 'page-number': String(pageNumber) } };
}

/** Set again every unlocked page a change touches: the pages named, and what follows them in their stories. */
/**
 * Cover text that is longer than its space steps down in size, as the engine's own cover fitting
 * does, and returns to the design's size when it can. Page numbers also keep to one line.
 */
export function fitCover(model, tools) {
  const at = model.pages.findIndex((p) => p.template.kind === 'cover'), page = model.pages[at];
  if (!page || isProtected(model, page)) return model;
  const source = tools.library.templates.find((t) => t.id === page.template.id), template = clone(page.template), house = new Map((source?.slots ?? []).map((s) => [s.id, s.style]));
  const flexible = (s) => s.style?.size && (s.cardPart === 'number' || s.field === 'featureTitle' || s.field === 'coverLine');
  for (const s of template.slots) if (flexible(s) && house.get(s.id)?.size) s.style = { ...s.style, size: house.get(s.id).size, leading: house.get(s.id).leading };
  const full = new Map(template.slots.filter(flexible).map((s) => [s.id, s.style]));
  let made = template;
  for (let attempt = 0; attempt < 60; attempt++) {
    const pages = [...model.pages]; pages[at] = pageEntry(model, { ...page, template: made });
    const { frames } = layoutIssue({ ...model, pages }, tools, { paint: false })[at], tight = new Set(frames.filter((f) => f.role === 'text' && (f.overset || (f.slot.cardPart === 'number' && f.count > 1))).map((f) => f.id));
    let changed = false;
    const next = clone(made);
    for (const s of next.slots) if (tight.has(s.id) && full.has(s.id)) {
      const from = full.get(s.id), size = Math.round((s.style.size - 0.5) * 100) / 100;
      if (size < from.size * 0.55) continue;
      s.style = { ...s.style, size, leading: Math.round((from.leading ?? from.size * 1.2) * (size / from.size) * 100) / 100 }; changed = true;
    }
    if (!changed) break;
    made = next;
  }
  if (JSON.stringify(made) === JSON.stringify(page.template)) return model;
  return { ...model, pages: model.pages.map((p, i) => (i === at ? pageEntry(model, { ...page, template: made }) : p)) };
}

export function settle(model, touched, tools) {
  const queue = new Set(touched), pages = [...model.pages], next = { ...model, pages }, ends = {};
  for (let i = 0; i < pages.length; i++) {
    let page = pages[i];
    if (page.template.kind === 'cover') continue;
    const articles = pageArticles(model, page);
    if (queue.has(page.id) && !isProtected(model, page)) {
      const blocks = pageBlocks(model.reservations, page.pageNumber, page.blocks);
      if (isSectionPage(page)) {
        const { list, arrangement } = page.template.sections;
        const made = composeSections({ live: tools.live, library: tools.library, design: page.template.design ?? null, pageNumber: page.pageNumber, blocks, sharedFields: page.sharedFields, sections: list, arrangement });
        const template = made.template ? { ...made.template, id: page.template.id } : { ...page.template, sections: { list, arrangement, noRoom: true } };
        page = pageEntry(model, { ...page, template, blocks });
      } else if (page.template.composer && page.articleIds.length && articles.length === page.articleIds.length) {
        const { composer } = page.template;
        const made = composePage({
          live: tools.live, library: tools.library, design: page.template.design ?? null, pageNumber: page.pageNumber, blocks, sharedFields: page.sharedFields, sizeOf: tools.sizeOf, pattern: composer.pattern, name: page.template.name, arrangement: composer.arrangement,
          stories: articles.map((article, k) => { const chain = flowOf(model, article.id), at = chain.indexOf(page.id), { continued, ...spec } = composer.stories[k] ?? defaultSpec(); return { article, spec, scale: spec.scale, continued: at > 0, more: at < chain.length - 1, start: at > 0 ? ends[article.id] ?? { done: true } : null }; }),
        });
        if (made.template) page = pageEntry(model, { ...page, template: { ...made.template, id: page.template.id }, blocks });
        else page = pageEntry(model, { ...page, blocks });
      } else {
        const template = clone(page.template), old = new Set(template.reservationLayout?.addedSlotIds ?? []);
        template.slots = template.slots.filter((s) => !old.has(s.id) && !s.id.startsWith('studio-reservation-'));
        attachBlocks(template, blocks, page.sharedFields, tools.library);
        page = pageEntry(model, { ...page, template, blocks });
      }
      pages[i] = page;
      for (const a of articles) { const chain = flowOf(model, a.id); for (const id of chain.slice(chain.indexOf(page.id) + 1)) queue.add(id); }
    }
    if (articles.some((a) => flowOf(model, a.id).length > 1)) {
      const { story } = tools.live.layoutPage({ template: page.template, articles, pageNumber: page.pageNumber, starts: Object.fromEntries(articles.filter((a) => a.id in ends).map((a) => [a.id, ends[a.id] ?? { done: true }])), sizeOf: tools.sizeOf, paint: false });
      for (const a of articles) if (story[a.id]) ends[a.id] = story[a.id].end;
    }
  }
  return fitCover(next, tools);
}

// ---- drafting -------------------------------------------------------------------------------------

/** Lower is better: suits its photos, crops little, prints sharp, ends near the foot of the page. */
export function scorePage(made, stories, tools, { patternPenalty = 0, avoid = [] } = {}) {
  const outcome = photoOutcome(made.template, stories.map((s) => s.article), tools.sizeOf);
  const crop = outcome.reduce((n, p) => n + Math.max(0, p.crop - 0.04) * 4, 0), soft = outcome.filter((p) => p.ppi < 150).length * 0.7, tiny = outcome.filter((p) => p.area < 9000).length * 0.8;
  const free = made.stories.reduce((n, s, i) => n + (stories[i].more ? 0 : Math.max(0, s.freeLines - 3) * 0.07), 0);
  return patternPenalty + crop + soft + tiny + free + (avoid.includes(made.template.composer.pattern) ? 0.6 : 0);
}

/** A run is worth its pages when the last one is mostly used. */
const isFull = (chain) => { const last = chain?.pages.at(-1)?.stories[0]; return !!last && last.freeLines <= last.capacity * 0.2; };
const specFor = (style, extra = {}) => ({ ...defaultSpec(style), ...extra });
function compose(ctx, pageNumber, stories, pattern, extra = {}) {
  return composePage({ live: ctx.tools.live, library: ctx.tools.library, design: ctx.design, pageNumber, blocks: ctx.blocksOf(pageNumber), sizeOf: ctx.tools.sizeOf, stories, pattern: pattern.key, name: pattern.name, ...extra });
}

/** Every one-page layout of one story, best first. */
export function onePageOptions(ctx, article, pageNumber, { style = ctx.style, avoid = [], story = {}, available = null, keepUnfit = false } = {}) {
  const out = [];
  for (const pattern of patternsFor(article, ctx.tools.sizeOf, { available })) {
    const stories = [{ article, spec: specFor(style, { ...(story.spec ?? {}), blocks: pattern.blocks }), ...story.flow }], made = compose(ctx, pageNumber, stories, pattern);
    if (!made.template || (!made.fits && !keepUnfit)) continue;
    out.push({ ...made, pattern, score: scorePage(made, stories, ctx.tools, { patternPenalty: pattern.penalty, avoid }) + (made.fits ? 0 : 50 + (made.stories[0].overset || 0) / 100) });
  }
  out.sort((a, b) => a.score - b.score);
  // A short story that leaves a hole gets a poster headline and more open text instead of white space.
  if (out[0]?.fits && !story.flow && out[0].stories[0].freeLines > 14 && !style.body) {
    const spec = { ...(story.spec ?? {}), headline: { ...(style.font ? { font: style.font } : {}), max: 66, lines: 3 }, body: { size: 10.5, leading: 14, gap: 5 } };
    const open = onePageOptions(ctx, article, pageNumber, { style: { ...style, body: spec.body }, avoid, story: { spec }, available });
    if (open[0] && open[0].stories[0].freeLines < out[0].stories[0].freeLines) out.unshift(...open.slice(0, 2));
  }
  return out;
}

/** One story over consecutive pages; the photos are shared out between them. */
export function chainOption(ctx, article, pageNumbers, { style = ctx.style, start = null, available = null, first = true, avoid = [] } = {}) {
  const [pageNumber, ...rest] = pageNumbers;
  if (!rest.length) return onePageOptions(ctx, article, pageNumber, { style, available, avoid, story: { flow: { continued: true, start } } }).slice(0, 1).map((made) => ({ score: made.score, pages: [made] }))[0] ?? null;
  const photos = available ?? photosOf(article).map((_, i) => i), wide = pageNumbers.length > 2 ? 3 : 5;
  let best = null;
  const patterns = patternsFor(article, ctx.tools.sizeOf, { available: photos }).filter((p) => p.photos.length < Math.max(2, photos.length) || photos.length < 2).slice(0, wide);
  for (const pattern of patterns) for (const scale of pattern.photos.length ? [1.2, 0.95, 0.75] : [1]) {
    const spec = specFor(style, { blocks: pattern.blocks, scale, headline: { ...(style.font ? { font: style.font } : {}), max: 42 } }), stories = [{ article, spec, scale, more: true, start, continued: !first }], made = compose(ctx, pageNumber, stories, pattern);
    if (!made.template || made.problems.length || !made.stories[0].end) continue;
    const next = chainOption(ctx, article, rest, { style, start: made.stories[0].end, available: photos.filter((i) => !pattern.photos.includes(i)), first: false, avoid: [pattern.key] });
    if (!next) continue;
    const score = scorePage(made, stories, ctx.tools, { avoid }) + (pattern.photos.length ? pattern.penalty * 0.3 : 0.5) + next.score * 0.8;
    if (!best || score < best.score) best = { score, pages: [{ ...made, pattern }, ...next.pages] };
  }
  return best;
}

/** Two or three short stories on one page. */
export function sharedOptions(ctx, articles, pageNumber, { style = ctx.style, limit = 1 } = {}) {
  const out = [], picks = articles.map((a) => patternsFor(a, ctx.tools.sizeOf, { maximum: 1 }).filter((p) => ['text', 'hero-bottom', 'inset-right', 'column-top', 'column-bottom', 'inset-top-right'].includes(p.key)));
  const narrow = (a) => patternsFor(a, ctx.tools.sizeOf, { maximum: 1 }).filter((p) => ['text', 'hero-top', 'hero-bottom'].includes(p.key));
  for (const arrangement of ARRANGEMENTS[articles.length] ?? []) {
    const lists = arrangement.key === 'stack' ? picks : articles.map(narrow), tries = [];
    for (let i = 0; i < 3; i++) tries.push(lists.map((l) => l[Math.min(i, l.length - 1)]));
    tries.push(lists.map((l) => l.find((p) => p.key === 'text') ?? l[0]));
    for (const patterns of tries) {
      const stories = articles.map((article, i) => ({ article, spec: specFor(style, { blocks: patterns[i].blocks }) })), made = compose(ctx, pageNumber, stories, { key: 'shared-' + arrangement.key, name: `${articles.length} stories · ${arrangement.name.toLowerCase()}` }, { arrangement: arrangement.key });
      if (made.fits) out.push({ ...made, pattern: { key: 'shared-' + arrangement.key }, score: scorePage(made, stories, ctx.tools) + patterns.reduce((n, p) => n + p.penalty * 0.5, 0) });
    }
  }
  return out.sort((a, b) => a.score - b.score).slice(0, limit);
}

export const draftContext = (model, tools, style = {}) => ({ tools, design: model.design, style, blocksOf: (n) => pageBlocks(model.reservations, n, []) });

/** A page with no stories: bookings on it, or an open space the editor still has to fill. */
export function openPage(model, tools, id, pageNumber, previous = null) {
  const blocks = pageBlocks(model.reservations, pageNumber, previous?.blocks ?? []), bleed = blocks.some((b) => b.rect[0] <= 10 && b.rect[1] <= 10), design = bleed ? null : model.design;
  const template = { id: `${design ?? 'classic'}-live-open`, name: blocks.length ? 'Booked page' : 'Open page', kind: 'custom', storyCount: 0, photoCount: 0, ...(design ? { design, art: 'interior' } : {}), slots: [], bodyFlows: {} };
  const box = contentBoxOf(template, tools.library), area = usableArea(box, blocks);
  const source = tools.library.templates.find((t) => t.kind === 'story' && !t.source && (t.design ?? null) === design && t.storyCount === 1);
  if (!bleed) template.slots.push(...clone(source.slots.filter((s) => s.role === 'text' || s.role === 'folio')));
  const open = !blocks.length || (area.usable && !area.obstacles.length);
  if (open) template.slots.push({ id: 'open-space', role: 'ad', rect: area.box.map((v) => Math.round(v * 100) / 100), text: 'OPEN SPACE' });
  attachBlocks(template, blocks, previous?.sharedFields ?? {}, tools.library);
  return pageEntry(model, { id, pageNumber, template, articleIds: [], blocks, sharedFields: previous?.sharedFields ?? {}, ...(open ? { open: true } : {}) });
}

/** The planner's stand-in cover picture, from an earlier issue. It is never a choice for a new one. */
export const SAMPLE_COVER = 'assets/source-cover-photo.jpeg';

/** A cover built on the house template with the strongest available photo. */
export function coverPage(model, tools, id, { templateId, featured, photo } = {}) {
  const template = clone(tools.library.templates.find((t) => t.id === (templateId ?? (model.design ? `${model.design}-cover` : COVER_CLASSIC))) ?? tools.library.templates.find((t) => t.id === COVER_CLASSIC));
  const slot = template.slots.find((s) => s.id === 'cover-photo'), frame = slot ? (slot.rect[2] - slot.rect[0]) / (slot.rect[3] - slot.rect[1]) : 2;
  const placed = [...model.articles.values()].filter((a) => model.pages.some((p) => p.template.kind !== 'cover' && p.articleIds.includes(a.id)));
  const rank = (a) => -(model.placements.find((p) => p.articleId === a.id)?.priority ?? 0);
  const photos = placed.flatMap((a) => a.photos.map((p, i) => ({ a, p, i, size: tools.sizeOf(p) }))).filter((x) => x.size);
  const best = photos.map((x) => ({ ...x, cost: rank(x.a) + Math.abs(Math.log(x.size.width / x.size.height / frame)) * 1.5 + Math.max(0, 1300 - x.size.width) / 500 + x.i * 0.15 })).sort((a, b) => a.cost - b.cost)[0];
  const chosen = [photo, model.cover.photoPath].find((path) => path && path !== SAMPLE_COVER) ?? best?.p.path, lead = photos.find((x) => x.p.path === chosen)?.a;
  const ids = featured ?? [...new Set([lead?.id, ...placed.sort((a, b) => rank(a) - rank(b)).map((a) => a.id)])].filter(Boolean).slice(0, 3);
  const own = { ...model.cover, mode: 'editable', articleIds: ids, line: model.cover.line ?? '', ...(chosen ? { photoPath: chosen } : {}) };
  return { page: pageEntry(model, { id, pageNumber: 1, template, articleIds: ids, blocks: [] }), cover: own };
}

/**
 * Draft the issue from its stories. Protected pages, bookings, allowed pages and priorities are kept;
 * stories that cannot be placed are reported, never dropped quietly.
 * options: {style: {body, byline, caption}, spreadOut (use spare pages for longer layouts), newId, keepOrder}
 */
const isWritten = (page) => (isSectionPage(page) ? page.template.sections.list.some((s) => !s.starter) : page.template.kind === 'custom' && !page.template.starter && page.template.slots.some((s) => s.role === 'piece' && s.fields));
export function draftIssue(model, tools, { style = {}, spreadOut = true, newId = () => 'page-' + crypto.randomUUID(), cover = true, onProgress } = {}) {
  const ctx = draftContext(model, tools, style), notes = [], unplaced = [], old = new Map(model.pages.map((p) => [p.pageNumber, p]));
  const kept = model.pages.filter((p) => (isProtected(model, p) || isWritten(p)) && p.pageNumber <= model.pageBudget), keptNumbers = new Map(kept.map((p) => [p.pageNumber, p])), keptStories = new Set(kept.filter((p) => p.template.kind !== 'cover').flatMap((p) => p.articleIds));
  const idOf = (n) => old.get(n)?.id ?? newId();
  const ids = new Map(Array.from({ length: model.pageBudget }, (_, i) => [i + 1, idOf(i + 1)]));
  const open = [], hasCover = cover && !model.reservations.some((r) => r.pageNumber === 1);
  for (let n = 1; n <= model.pageBudget; n++) {
    if (keptNumbers.has(n) || (n === 1 && hasCover)) continue;
    const blocks = ctx.blocksOf(n), area = usableArea(contentBoxOf({ design: model.design }, tools.library), blocks), size = (area.box[2] - area.box[0]) * (area.box[3] - area.box[1]);
    if (area.usable && size > 90000) open.push(n);
  }
  const rule = (id) => model.placements.find((p) => p.articleId === id) ?? {};
  // A story on a kept page is only partly free: the rest of its run must be kept too.
  for (const id of keptStories) for (const pid of flowOf(model, id)) if (!kept.some((p) => p.id === pid)) notes.push(`“${model.articles.get(id)?.title}” is on a kept page. Its other pages were left as they were.`);
  for (const p of model.pages) if (!keptNumbers.has(p.pageNumber) && p.template.kind !== 'cover' && p.articleIds.some((id) => keptStories.has(id))) { keptNumbers.set(p.pageNumber, p); kept.push(p); open.splice(open.indexOf(p.pageNumber), open.includes(p.pageNumber) ? 1 : 0); }
  const order = [...model.articles.values()].filter((a) => !keptStories.has(a.id) && a.body.trim());
  for (const a of model.articles.values()) if (!a.body.trim() && !keptStories.has(a.id)) unplaced.push({ id: a.id, reason: 'It has no text yet' });

  // How many pages each story needs on a clean page, and what it could use.
  const trial = 2, clean = { ...ctx, blocksOf: () => [] };
  const units = order.map((a, i) => {
    onProgress?.(`Measuring “${a.title}”`);
    const one = onePageOptions(clean, a, trial)[0];
    let pages = 1;
    if (!one) for (pages = 2; pages <= 5 && !chainOption(clean, a, Array.from({ length: pages }, (_, k) => trial + k)); pages++);
    const width = 211, height = tools.live.storyHeight(a, { kind: 'story', design: model.design, slots: [] }, {}, width).height;
    return { stories: [a], pages, order: i, priority: rule(a.id).priority ?? 0, columns: height / 640, photos: a.photos.length, crowded: one ? one.score : 9 };
  });
  const need = () => units.reduce((n, u) => n + u.pages, 0);
  // Too much copy: put short stories together, then leave out the lowest priority.
  while (need() > open.length) {
    const single = units.filter((u) => u.pages === 1 && u.stories.length < 3 && !u.fixed).sort((a, b) => a.columns - b.columns);
    let joined = false;
    outer: for (let i = 0; i < single.length; i++) for (let j = i + 1; j < single.length; j++) {
      const a = single[i], b = single[j], stories = [...a.stories, ...b.stories];
      if (stories.length > 3 || a.columns + b.columns > 2.9) continue;
      const look = [style, { ...style, body: TIGHTER[0] }, { ...style, body: TIGHTER[1] }].find((l) => sharedOptions(clean, stories, trial, { style: l }).length);
      if (look) { a.stories = stories; a.columns += b.columns; a.order = Math.min(a.order, b.order); units.splice(units.indexOf(b), 1); joined = true; break outer; }
    }
    if (joined) continue;
    const drop = [...units].sort((a, b) => a.priority - b.priority || a.stories.length - b.stories.length || b.order - a.order)[0];
    if (!drop) break;
    units.splice(units.indexOf(drop), 1);
    for (const s of drop.stories) unplaced.push({ id: s.id, reason: `No room was left in the last draft. It needs about ${drop.pages} page${drop.pages === 1 ? '' : 's'}` });
  }
  // Room to spare: longer stories and those with several photos open out over a second page.
  if (spreadOut) for (const u of [...units].filter((u) => u.stories.length === 1 && u.pages === 1 && (u.columns > 1.7 || (u.photos > 2 && u.columns > 1))).sort((a, b) => b.priority - a.priority || (b.columns + b.photos * 0.4) - (a.columns + a.photos * 0.4))) {
    if (need() + 1 > open.length) break;
    if (isFull(chainOption(clean, u.stories[0], [trial, trial + 1]))) u.pages = 2;
  }

  // Give each unit a run of consecutive pages: fixed pages first, then reading order, spreads on facing pages.
  const free = new Set(open), runs = new Map();
  const runAt = (n, length) => Array.from({ length }, (_, k) => n + k).every((p) => free.has(p));
  const take = (u, n) => { runs.set(u, Array.from({ length: u.pages }, (_, k) => n + k)); for (const p of runs.get(u)) free.delete(p); };
  const allowed = (u) => { const lists = u.stories.map((s) => rule(s.id).allowedPages).filter((l) => l?.length); return lists.length ? (n) => lists.every((l) => runs.size >= 0 && Array.from({ length: u.pages }, (_, k) => n + k).every((p) => l.includes(p))) : null; };
  const queue = [...units].sort((a, b) => (allowed(b) ? 1 : 0) - (allowed(a) ? 1 : 0) || a.order - b.order);
  const waiting = [];
  for (const u of queue.filter((x) => allowed(x))) {
    const ok = allowed(u), at = [...free].sort((a, b) => a - b).find((n) => runAt(n, u.pages) && ok(n));
    if (at) take(u, at); else for (const s of u.stories) unplaced.push({ id: s.id, reason: 'None of its allowed pages has room' });
  }
  const rest = queue.filter((x) => !allowed(x));
  while (rest.length) {
    const n = Math.min(...free);
    if (!Number.isFinite(n)) break;
    let i = 0;
    if (rest[0].pages > 1 && n % 2 === 1) { const single = rest.findIndex((u) => u.pages === 1); if (single > 0) i = single; }
    if (!runAt(n, rest[i].pages)) { const fits = rest.findIndex((u) => runAt(n, u.pages)); if (fits < 0) { waiting.push(n); free.delete(n); continue; } i = fits; }
    const [u] = rest.splice(i, 1);
    take(u, n);
  }
  for (const u of rest) for (const s of u.stories) unplaced.push({ id: s.id, reason: `It needs ${u.pages} pages in a row, and no such run is free` });

  // Set the pages.
  const made = new Map(), flows = Object.fromEntries(Object.entries(model.flows).filter(([id]) => keptStories.has(id))), recent = [];
  for (const [u, numbers] of [...runs].sort((a, b) => a[1][0] - b[1][0])) {
    onProgress?.(`Setting page ${numbers[0]}`);
    const [a] = u.stories, avoid = recent.slice(-2);
    let result = null, look = null;
    for (const attempt of [style, ...TIGHTER.map((body) => ({ ...style, body }))]) {
      look = attempt;
      result = u.stories.length > 1 ? sharedOptions(ctx, u.stories, numbers[0], { style: attempt }).map((m) => [m])[0] : numbers.length > 1 ? chainOption(ctx, a, numbers, { style: attempt, avoid })?.pages : onePageOptions(ctx, a, numbers[0], { style: attempt, avoid }).slice(0, 1).map((m) => [m])[0];
      if (result) break;
    }
    // Rather than lose every photo, set the text in the October print size.
    if (result && u.stories.length === 1 && a.photos.length && !style.body && !result.some((m) => m.template.photoCount)) {
      const attempt = { ...style, body: TIGHTER[0] }, withPhoto = onePageOptions(ctx, a, numbers[0], { style: attempt, avoid }).find((m) => m.template.photoCount);
      if (withPhoto && numbers.length === 1) { result = [withPhoto]; look = attempt; }
    }
    if (!result) { for (const s of u.stories) unplaced.push({ id: s.id, reason: `It did not fit the space left on page ${numbers[0]}` }); continue; }
    if (look !== style) notes.push(`Page ${numbers[0]} uses ${look.body.size}/${look.body.leading} body text so “${a.title}” fits.`);
    result.forEach((m, k) => { made.set(numbers[k], pageEntry(model, { id: ids.get(numbers[k]), pageNumber: numbers[k], template: m.template, articleIds: m.articleIds, blocks: ctx.blocksOf(numbers[k]) })); recent.push(m.pattern.key); });
    if (numbers.length > 1) flows[a.id] = { pageIds: numbers.map((n) => ids.get(n)) };
  }
  const pages = Array.from({ length: model.pageBudget }, (_, i) => i + 1).map((n) => keptNumbers.get(n) ?? made.get(n) ?? (n === 1 && hasCover ? null : openPage(model, tools, ids.get(n), n)));
  let next = { ...model, pages: pages.filter(Boolean), flows };
  if (pages[0] === null) { const c = coverPage(next, tools, ids.get(1)); next = fitCover({ ...next, pages: [c.page, ...next.pages], cover: c.cover }, tools); }
  // Sections written beside a story stay with it. A sample nobody wrote goes with the old layout.
  const carried = keepSections(model, next, tools, (s) => !s.starter);
  next = carried.model;
  if (carried.lost.length) notes.push(`${carried.lost.length === 1 ? 'A section' : `${carried.lost.length} sections`} (${carried.lost.map((s) => s.content.heading || kindOf(s.kind).label).join(', ')}) had no composed page to go to. Undo to get ${carried.lost.length === 1 ? 'it' : 'them'} back.`);
  const openNumbers = next.pages.filter((p) => p.open).map((p) => p.pageNumber);
  if (openNumbers.length) notes.push(`${openNumbers.length === 1 ? 'Page' : 'Pages'} ${openNumbers.join(', ')} ${openNumbers.length === 1 ? 'is' : 'are'} open: add an ad, a feature or another story.`);
  return { model: { ...next, notes, unplaced }, notes, unplaced };
}

// ---- edits ----------------------------------------------------------------------------------------

const replacePage = (model, id, fn) => ({ ...model, pages: model.pages.map((p) => (p.id === id ? fn(p) : p)) });
export const editTemplate = (model, pageId, fn) => replacePage(model, pageId, (page) => { const template = clone(page.template); fn(template, page); return { ...page, template, baseTemplate: template }; });
/** Change one story's description on a composed page. */
export const editSpec = (model, pageId, story, fn) => editTemplate(model, pageId, (t) => fn(t.composer.stories[story]));
export const editPlacement = (model, articleId, fields) => ({ ...model, placements: model.placements.map((p) => (p.articleId === articleId ? { ...p, ...fields } : p)) });

/** Put sections back beside their stories after a new layout, and set the pages they land on. */
export function keepSections(before, after, tools, wanted) {
  const { model, lost, touched } = carrySections(before, after, flowOf, wanted);
  return { model: touched.length ? settle(model, touched, tools) : model, lost };
}
/** Where a continued story starts on a page: what its earlier pages have already set. */
export const startsFor = (model, tools) => { const set = layoutIssue(model, tools); return (pageId, articleId) => { const run = flowOf(model, articleId), before = run[run.indexOf(pageId) - 1]; return set.find((p) => p.page.id === before)?.story[articleId]?.end ?? { done: true }; }; };

/** Replace a page's layout. Its stories keep their runs. */
export const usePage = (model, pageId, made) => replacePage(model, pageId, (page) => pageEntry(model, { ...page, open: undefined, template: made.template, articleIds: made.articleIds ?? page.articleIds, blocks: pageBlocks(model.reservations, page.pageNumber, page.blocks) }));

/** Library layouts for the stories on a page, with photos matched and the copy measured. */
export function libraryOptions(model, tools, page, { design = model.design } = {}) {
  const articles = pageArticles(model, page), blocks = pageBlocks(model.reservations, page.pageNumber, page.blocks);
  if (blocks.length || !articles.length || articles.some((a) => flowOf(model, a.id).length > 1)) return [];
  const sizes = new Map(articles.flatMap((a) => a.photos.map((p) => [p.path, tools.sizeOf(p)])).filter(([, s]) => s));
  const out = [];
  for (const source of tools.library.templates) {
    if (source.kind !== 'story' || source.source || (source.design ?? null) !== (design ?? null) || source.storyCount !== articles.length) continue;
    let template;
    try { template = assignPhotos(source, articles, sizes); } catch { continue; }
    
    if (template.slots.some((s) => s.role === 'photo' && !s.asset && !articles[s.articleIndex ?? 0]?.photos[s.photoIndex ?? 0])) continue;
    const { story, frames } = tools.live.layoutPage({ template, articles, pageNumber: page.pageNumber, sizeOf: tools.sizeOf, paint: false }), stories = articles.map((a) => story[a.id]).filter(Boolean);
    const heads = frames.filter((f) => f.role === 'headline' && f.overset).length, over = stories.reduce((n, s) => n + s.overset, 0), free = stories.reduce((n, s) => n + s.freeLines, 0), outcome = photoOutcome(template, articles, tools.sizeOf);
    out.push({ template, articleIds: page.articleIds, stories, fits: !over && !heads && stories.length === articles.length, score: over / 60 + heads * 4 + free * 0.05 + outcome.reduce((n, p) => n + p.crop * 3 + (p.ppi < 150 ? 0.7 : 0), 0) + Math.abs(articles.reduce((n, a) => n + a.photos.length, 0) - outcome.length) * 0.4 });
  }
  return out.sort((a, b) => a.score - b.score);
}

/** Exchange two pages' contents. Runs of a continued story move together or not at all. */
export function movePage(model, tools, pageId, to) {
  const from = model.pages.find((p) => p.id === pageId), target = model.pages.find((p) => p.pageNumber === to);
  if (!from || !target || from === target) return { model, error: null };
  const multi = (p) => p.template.kind !== 'cover' && p.articleIds.some((id) => flowOf(model, id).length > 1);
  if (from.template.kind === 'cover' || target.template.kind === 'cover') return { model, error: 'The front cover stays on page 1.' };
  if (isProtected(model, from) || isProtected(model, target)) return { model, error: 'Unlock both pages first.' };
  if (multi(from) || multi(target)) return { model, error: 'A story that runs over several pages has to stay in order. Put it on one page first.' };
  const rule = (p, n) => p.articleIds.find((id) => { const list = model.placements.find((x) => x.articleId === id)?.allowedPages; return list?.length && !list.includes(n); });
  const barred = rule(from, to) ?? rule(target, from.pageNumber);
  if (barred) return { model, error: `“${model.articles.get(barred)?.title}” is not allowed on that page.` };
  // Bookings belong to page numbers, so the stories move and the ads stay.
  const swap = (p, n) => ({ ...p, pageNumber: n, controls: { 'page-number': String(n) }, blocks: p.blocks.filter((b) => !b.id.startsWith('studio-reservation-')) });
  let next = { ...model, pages: model.pages.map((p) => (p === from ? swap(target, from.pageNumber) : p === target ? swap(from, target.pageNumber) : p)) };
  next = { ...next, pages: next.pages.map((p) => (p.id === target.id || p.id === from.id) && !p.articleIds.length && (p.open || p.template.name === 'Booked page') ? openPage(next, tools, p.id, p.pageNumber, p) : p) };
  return { model: settle(next, [from.id, target.id], tools), error: null };
}

/** Put stories on a page (or take them off), choosing the best layout. Their earlier pages open up. */
export function placeStories(model, tools, pageId, articleIds, { style = {}, keep = 'type' } = {}) {
  const page = model.pages.find((p) => p.id === pageId), ctx = draftContext(model, tools, style);
  if (!page || isProtected(model, page)) return { model, error: 'Unlock this page first.' };
  const moved = new Set([...articleIds, ...page.articleIds]), affected = model.pages.filter((p) => p.template.kind !== 'cover' && p.articleIds.some((id) => moved.has(id)));
  if (affected.some((p) => isProtected(model, p))) return { model, error: 'One of these stories is on a locked page.' };
  let next = { ...model, flows: Object.fromEntries(Object.entries(model.flows).filter(([id]) => !moved.has(id))) };
  const articles = articleIds.map((id) => model.articles.get(id));
  next = { ...next, pages: next.pages.map((p) => { if (!affected.includes(p) && p.id !== pageId) return p; const left = p.id === pageId ? [] : p.articleIds.filter((id) => !moved.has(id)); return left.length ? { ...p, articleIds: left } : openPage(next, tools, p.id, p.pageNumber, p); }) };
  for (const p of affected) { const now = next.pages.find((x) => x.id === p.id); if (p.id !== pageId && now.articleIds.length) { const made = bestFor(ctx, now.articleIds.map((id) => model.articles.get(id)), p.pageNumber); if (made) next = usePage(next, p.id, made); } }
  if (!articles.length) return { ...keepSections(model, next, tools), error: null };
  const made = bestFor(ctx, articles, page.pageNumber, keep);
  if (!made) return { model, error: articles.length > 1 ? 'These stories do not fit on one page together, even in smaller type and without photos.' : 'This story does not fit here.' };
  return { ...keepSections(model, usePage(next, pageId, made), tools), error: null, fits: made.fits, note: madeNote(made, articles) };
}
/**
 * The best page for these stories. When the house size is too long the type gets smaller, as in a
 * draft. `keep: 'photos'` would rather have smaller type than leave a photo out.
 */
function bestFor(ctx, articles, n, keep = 'type') {
  let best = null;
  for (const style of [ctx.style, ...TIGHTER.map((body) => ({ ...ctx.style, body }))]) {
    const made = articles.length === 1 ? onePageOptions(ctx, articles[0], n, { style }) : sharedOptions(ctx, articles, n, { style, limit: Infinity });
    if (!made.length) continue;
    if (keep !== 'photos') return { ...made[0], body: style.body };
    const most = Math.max(...made.map((m) => m.template.photoCount));
    if (!best || most > best.template.photoCount) best = { ...made.find((m) => m.template.photoCount === most), body: style.body };
  }
  return best ?? (articles.length === 1 ? onePageOptions(ctx, articles[0], n, { keepUnfit: true })[0] : null);
}
/** What it took to fit, in words. */
function madeNote(made, articles) {
  const left = articles.reduce((n, a) => n + a.photos.length, 0) - made.template.photoCount;
  return [made.fits && made.body && `${made.body.size} pt text`, left > 0 && `${left} photo${left === 1 ? '' : 's'} left out`].filter(Boolean).join(' · ') || undefined;
}

/** Set one story over a run of pages that starts on `pageId`. */
export function runStory(model, tools, pageId, articleId, count, { style = {}, whole = false } = {}) {
  const start = model.pages.find((p) => p.id === pageId), article = model.articles.get(articleId);
  const run = Array.from({ length: count }, (_, k) => model.pages.find((p) => p.pageNumber === start.pageNumber + k)), previous = flowOf(model, articleId);
  if (run.some((p) => !p || p.template.kind === 'cover')) return { model, error: 'There are not enough pages after this one.' };
  if (run.some((p) => isProtected(model, p)) || model.pages.some((p) => previous.includes(p.id) && isProtected(model, p))) return { model, error: 'One of these pages is locked.' };
  const busy = run.find((p) => p.articleIds.some((id) => id !== articleId));
  if (busy) return { model, error: `Page ${busy.pageNumber} already has another story. Move it first.` };
  const ctx = draftContext(model, tools, style), one = count === 1 && bestFor(ctx, [article], start.pageNumber);
  let pages = count === 1 ? [one].filter(Boolean) : chainOption(ctx, article, run.map((p) => p.pageNumber))?.pages, body;
  // Asked to take fewer pages, a story may be set in smaller type.
  if (whole && count > 1) for (const look of TIGHTER) { if (pages?.length) break; body = look; pages = chainOption(ctx, article, run.map((p) => p.pageNumber), { style: { ...style, body } })?.pages; }
  if (!pages?.length || (whole && !pages.every((p) => p.fits || count > 1))) return { model, error: whole ? `The story does not fit on ${count === 1 ? 'one page' : `${count} pages`}.` : `The story does not fill ${count} pages.` };
  const flows = { ...model.flows }; delete flows[articleId];
  if (count > 1) flows[articleId] = { pageIds: run.map((p) => p.id) };
  let next = { ...model, flows, pages: model.pages.map((p) => (previous.includes(p.id) && !run.includes(p) ? openPage(model, tools, p.id, p.pageNumber, p) : p)) };
  run.forEach((p, k) => { next = usePage(next, p.id, pages[k]); });
  return { ...keepSections(model, next, tools), error: null, note: count === 1 ? madeNote(one, [article]) : body && `${body.size} pt text` };
}

/** Use a library page (an ad, a house feature, a custom layout) that needs no story. */
/** Starting copy for the library's feature blocks, written so the engine prints it as text. */
const FEATURES = {
  'piece-president-qa': { heading: 'Ask the president', question: 'Your question', answer: 'The president’s answer' },
  'piece-board-members': { heading: 'Meet the board', body: '**Member name, role**\n\nShort introduction\n\n**Member name, role**\n\nShort introduction' },
  'piece-interview': { heading: 'In conversation', body: '**Your question**\n\nThe answer\n\n**Your question**\n\nThe answer' },
  'piece-events': { heading: 'On campus', body: '**Event title**\n\nDate, time and place\n\n**Event title**\n\nDate, time and place' },
  'piece-pull-quote': { heading: '“Your quotation”', body: 'Name of the speaker' },
  'piece-custom': { heading: 'Heading', body: 'Your copy' },
};
export function useLibraryPage(model, tools, pageId, templateId) {
  const page = model.pages.find((p) => p.id === pageId), source = clone(tools.library.templates.find((t) => t.id === templateId)), blocks = pageBlocks(model.reservations, page.pageNumber, page.blocks);
  let template = source;
  if (!source.source && !source.design && !source.slots.some((s) => s.rect[0] <= 10 && s.rect[1] <= 10)) {
    // The classic library draws these on a bare page. Put them inside the house frame.
    const open = openPage({ ...model, reservations: [] }, tools, pageId, page.pageNumber).template, area = open.slots.find((s) => s.id === 'open-space');
    template = { ...source, ...(open.design ? { design: open.design, art: open.art } : {}), slots: [...open.slots.filter((s) => s !== area), ...source.slots.filter((s) => s.role !== 'folio').map((s) => (FEATURES[templateId] ? { ...s, rect: area.rect, fields: { ...FEATURES[templateId] }, bodyFormat: 'markdown' } : s))] };
  }
  if (template.slots.some((s) => s.role === 'piece' && s.fields)) template.starter = true;
  attachBlocks(template, blocks, page.sharedFields, tools.library);
  return replacePage(model, pageId, () => pageEntry(model, { ...page, open: undefined, template, articleIds: [], blocks }));
}
/** The words of a feature block. Any change clears the "sample wording" warning. */
export const setFeature = (model, pageId, slotId, fields) => replacePage(model, pageId, (page) => {
  const { starter, ...template } = page.template;
  return pageEntry(model, { ...page, template: { ...template, slots: template.slots.map((s) => (s.id === slotId ? { ...s, fields: { ...s.fields, ...fields } } : s)) } });
});

// ---- saving ---------------------------------------------------------------------------------------

/** The planner recipe for this model. Unknown fields of an earlier recipe are kept. */
export function toRecipe(model, previous = null) {
  const selected = model.pages.find((p) => p.template.kind === 'story') ?? model.pages[0], plan = previous?.issueBundle?.layoutPlan ?? {};
  const featured = model.pages.find((p) => p.template.kind === 'cover')?.articleIds ?? [];
  return {
    ...(previous ?? {}), schemaVersion: 'ote.designcraft.plan.v1', templateId: selected.templateId, baseTemplate: selected.template, articleIds: selected.articleIds, blocks: selected.blocks, sharedFields: selected.sharedFields ?? {},
    controls: { ...(previous?.controls ?? {}), 'page-number': String(selected.pageNumber), 'page-count': String(model.pageBudget) }, savedPages: model.pages,
    issueBundle: {
      ...(previous?.issueBundle ?? {}), schemaVersion: 'ote.designcraft.issue.v1', issue: { ...(previous?.issueBundle?.issue ?? {}), ...model.info }, articles: [],
      layoutPlan: { ...plan, cover: { ...model.cover, mode: 'editable', articleIds: featured }, truck: plan.truck ?? { mode: 'editable', pageIds: [] }, articleFlows: model.flows, pages: [] },
    },
    assetRefs: { ...(previous?.assetRefs ?? {}), ...Object.fromEntries(model.reservations.filter((r) => r.artworkPath).map((r) => [reservationAsset(r), r.artworkPath])) },
    mediaOverrides: model.overrides, unplaced: (model.unplaced ?? []).filter((u) => model.articles.has(u.id) && !flowOf(model, u.id).length),
  };
}
