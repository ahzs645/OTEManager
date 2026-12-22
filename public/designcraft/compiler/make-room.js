/** Finding a place for a story when the issue is full, and mending pages whose stories or photos have gone. */
import { flowOf, isProtected, placeStories, runStory, openPage, settle, editPlacement } from './live-issue.js';
import { isSectionPage } from './live-sections.js';

const clone = (value) => structuredClone(value);
const short = (title) => (title.length > 34 ? title.slice(0, 32).trimEnd() + '…' : title);
const titleOf = (model, id) => model.articles.get(id)?.title ?? 'A removed story';
const list = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`);

/** Roughly how many columns of text a story fills at the house size. */
export const columnsOf = (model, tools, article) => tools.live.storyHeight(article, { kind: 'story', design: model.design, slots: [] }, {}, 211).height / 640;

/**
 * Every way to get one more story into the issue, in the order an editor would want them: an open
 * page, sharing a page (once keeping photos, once keeping the type size), setting a long story over
 * fewer pages, then taking another story's place. Each is only a proposal until it is tried.
 */
export function roomOptions(model, tools, articleId, { style = {} } = {}) {
  const article = model.articles.get(articleId); if (!article) return [];
  const own = columnsOf(model, tools, article), rule = model.placements.find((p) => p.articleId === articleId)?.allowedPages, allowed = (n) => !rule?.length || rule.includes(n);
  const inside = model.pages.filter((p) => p.template.kind !== 'cover' && !isProtected(model, p)), alone = (p) => p.articleIds.every((id) => flowOf(model, id).length === 1), open = [], join = [], fewer = [], swap = [];
  const rank = (id) => model.placements.find((p) => p.articleId === id)?.priority ?? 0;
  for (const page of inside) {
    const n = page.pageNumber, names = page.articleIds.map((id) => `“${short(titleOf(model, id))}”`);
    if (page.open && !page.articleIds.length && allowed(n)) {
      open.push({ key: `room-open-${n}`, pageId: page.id, label: `Page ${n}, which is open`, edit: (m) => placeStories(m, tools, page.id, [articleId], { style }) });
      const next = inside.find((p) => p.pageNumber === n + 1 && p.open && !p.articleIds.length);
      if (next && own > 2 && allowed(n + 1)) open.push({ key: `room-run-${n}`, pageId: page.id, label: `Pages ${n} and ${n + 1}, which are open`, edit: (m) => runStory(m, tools, page.id, articleId, 2, { style }) });
    }
    if (!page.articleIds.length || isSectionPage(page) || !allowed(n)) continue;
    if (alone(page) && page.articleIds.length < 3 && own + page.articleIds.reduce((sum, id) => sum + columnsOf(model, tools, model.articles.get(id)), 0) < 3.7) {
      for (const [keep, detail] of [['photos', 'Keeps as many photos as it can, in smaller type if needed'], ['type', 'Keeps the type size, and leaves photos out if needed']]) join.push({ key: `room-join-${n}-${keep}`, pageId: page.id, label: `Page ${n}, with ${list(names)}`, detail, edit: (m) => placeStories(m, tools, page.id, [...page.articleIds, articleId], { style, keep }) });
    }
    if (alone(page) && page.articleIds.length === 1) swap.push({ rank: rank(page.articleIds[0]), key: `room-swap-${n}`, pageId: page.id, label: `Page ${n}, instead of ${names[0]}`, detail: 'That story goes back to the ones with no page', edit: (m) => { const put = placeStories(m, tools, page.id, [articleId], { style }); return put.error ? put : { ...put, model: mendCover(put.model, articleId) }; } });
  }
  // A story over several pages can give one back.
  for (const id of model.articles.keys()) {
    const run = flowOf(model, id).map((pid) => model.pages.find((p) => p.id === pid)).filter(Boolean);
    if (run.length < 2 || run.some((p) => isProtected(model, p) || p.articleIds.length > 1) || !allowed(run.at(-1).pageNumber)) continue;
    const [first] = run, last = run.at(-1), left = run.length - 1;
    fewer.push({
      key: `room-less-${last.pageNumber}`, pageId: last.id, label: `Page ${last.pageNumber}, shortening “${short(titleOf(model, id))}”`, detail: `Sets that story on ${left === 1 ? 'one page' : `${left} pages`}`,
      edit: (m) => { const less = runStory(m, tools, first.id, id, left, { style, keep: 'type', whole: true }); if (less.error) return less; const put = placeStories(less.model, tools, last.id, [articleId], { style }); return put.error ? put : { ...put, note: [less.note && `Shortened story: ${less.note}`, put.note].filter(Boolean).join(' · ') }; },
    });
  }
  return [...open, ...join, ...fewer, ...swap.sort((a, b) => a.rank - b.rank)];
}

/** The cover only names stories that are inside. One that has gone gives its line to `prefer`, or to another placed story. */
function mendCover(model, prefer = null, fill = false) {
  const cover = model.pages.find((p) => p.template.kind === 'cover' && !p.template.sourceCover); if (!cover || isProtected(model, cover)) return model;
  const placed = [...model.articles.keys()].filter((id) => flowOf(model, id).length), spare = [prefer, ...placed].filter((id) => placed.includes(id) && !cover.articleIds.includes(id)), used = new Set();
  const take = () => { const id = spare.find((x) => !used.has(x)); used.add(id); return id; };
  const ids = cover.articleIds.map((id) => (placed.includes(id) ? id : take())).filter(Boolean);
  if (fill) for (const lines = new Set(cover.template.slots.filter((s) => s.field === 'featureTitle').map((s) => s.articleIndex)).size; ids.length < Math.min(3, lines);) { const id = take(); if (!id) break; ids.push(id); }
  if (JSON.stringify(ids) === JSON.stringify(cover.articleIds)) return model;
  return { ...model, cover: { ...model.cover, articleIds: ids }, pages: model.pages.map((p) => (p === cover ? { ...p, articleIds: ids } : p)) };
}

/** Leave a story out of this issue. It stays assigned, and can be included again from the plan. */
export function holdStory(model, tools, articleId) {
  let next = model;
  for (const pid of flowOf(model, articleId)) {
    const page = next.pages.find((p) => p.id === pid); if (!page || !page.articleIds.includes(articleId)) continue;
    const result = placeStories(next, tools, pid, page.articleIds.filter((id) => id !== articleId)); if (result.error) return { model, error: result.error };
    next = result.model;
  }
  next = editPlacement(next, articleId, { included: false, pageIds: [] });
  const articles = new Map(next.articles); articles.delete(articleId);
  next = mendCover({ ...next, articles });
  return { model: { ...next, unplaced: (next.unplaced ?? []).filter((u) => u.id !== articleId) }, error: null };
}

/** Pages are added and removed in fours, as they are printed. */
export const pagesToAdd = (model) => 4 - (model.pageBudget % 4);
const renumber = (page, n) => ({ ...page, pageNumber: n, controls: { ...(page.controls ?? {}), 'page-number': String(n) }, blocks: page.blocks.filter((b) => !b.id.startsWith('studio-reservation-')) });
/** New open pages go in at the end, before a back page that is booked. */
export function addPages(model, tools, count = pagesToAdd(model), newId = () => 'page-' + crypto.randomUUID()) {
  if (model.pageBudget + count > 128) return { model, error: 'An issue can have up to 128 pages.' };
  const last = model.pages.at(-1), back = last && last.pageNumber === model.pageBudget && last.template.kind !== 'cover' && model.reservations.some((r) => r.pageNumber === model.pageBudget);
  if (back && (isProtected(model, last) || model.reservations.some((r) => r.pageNumber === model.pageBudget && r.locked))) return { model, error: `Unlock page ${model.pageBudget} first: its ad has to move to the new back page.` };
  const from = back ? model.pageBudget : model.pageBudget + 1, budget = model.pageBudget + count;
  let next = { ...model, pageBudget: budget, reservations: back ? model.reservations.map((r) => (r.pageNumber === model.pageBudget ? { ...r, pageNumber: budget } : r)) : model.reservations };
  const fresh = Array.from({ length: count }, (_, k) => openPage(next, tools, newId(), from + k));
  next = { ...next, pages: [...model.pages.filter((p) => p !== last || !back), ...fresh, ...(back ? [renumber(last, budget)] : [])] };
  return { model: back ? settle(next, [last.id], tools) : next, error: null };
}
/** Take open pages out, the last ones first, and move the pages after them forward. */
export function removeOpenPages(model, tools, count) {
  const gone = new Set(model.pages.filter((p) => p.open && !p.articleIds.length && !isProtected(model, p)).slice(-count).map((p) => p.id));
  if (gone.size < count) return { model, error: `There are not ${count} open pages.` };
  const numbers = new Map(); let n = 0;
  for (const p of model.pages) if (!gone.has(p.id)) numbers.set(p.pageNumber, ++n);
  const moved = model.pages.filter((p) => !gone.has(p.id) && numbers.get(p.pageNumber) !== p.pageNumber);
  if (moved.some((p) => isProtected(model, p)) || model.reservations.some((r) => r.locked && numbers.get(r.pageNumber) !== r.pageNumber)) return { model, error: 'A page after these is locked, so it cannot move forward.' };
  const barred = moved.flatMap((p) => p.articleIds.filter((id) => { const only = model.placements.find((x) => x.articleId === id)?.allowedPages; return only?.length && !only.includes(numbers.get(p.pageNumber)); }))[0];
  if (barred) return { model, error: `“${short(titleOf(model, barred))}” is not allowed on the page it would move to.` };
  let next = { ...model, pageBudget: model.pageBudget - count, reservations: model.reservations.filter((r) => numbers.has(r.pageNumber)).map((r) => ({ ...r, pageNumber: numbers.get(r.pageNumber) })) };
  next = { ...next, pages: model.pages.filter((p) => !gone.has(p.id)).map((p) => (moved.includes(p) ? renumber(p, numbers.get(p.pageNumber)) : p)) };
  next = { ...next, pages: next.pages.map((p) => (!p.articleIds.length && p.open ? openPage(next, tools, p.id, p.pageNumber, p) : p)) };
  return { model: settle(next, moved.map((p) => p.id), tools), error: null };
}

const usedPhotos = (block) => [block.photo, ...(block.photos ?? [])].filter(Number.isInteger);
/** Pages left behind by a change made elsewhere: a story was taken out in the plan, or a photo unticked. */
export function brokenPages(model) {
  const lost = [], bare = [];
  for (const page of model.pages) {
    if (page.template.kind !== 'story' || isProtected(model, page) || page.articleIds.some((id) => !model.articles.has(id))) continue;
    if (page.articleIds.length < (page.template.storyCount ?? 1)) { lost.push(page.id); continue; }
    if (page.template.composer && page.articleIds.some((id, i) => (page.template.composer.stories[i]?.blocks ?? []).some((b) => usedPhotos(b).some((k) => !model.articles.get(id).photos[k])))) bare.push(page.id);
  }
  return { lost, bare };
}
/** Open the pages that lost their only story, lay shared ones out again, and close the gaps photos left. */
export function mendPages(model, tools) {
  const { lost, bare } = brokenPages(model), numbers = [...lost, ...bare].map((id) => model.pages.find((p) => p.id === id).pageNumber).sort((a, b) => a - b);
  let next = model;
  for (const id of lost) {
    const page = next.pages.find((p) => p.id === id), rest = page.articleIds;
    const made = rest.length ? placeStories(next, tools, id, rest) : null;
    next = made && !made.error ? made.model : { ...next, pages: next.pages.map((p) => (p.id === id ? openPage(next, tools, p.id, p.pageNumber, p) : p)) };
  }
  if (bare.length) {
    const set = new Set(bare);
    next = { ...next, pages: next.pages.map((p) => {
      if (!set.has(p.id)) return p;
      const template = clone(p.template);
      p.articleIds.forEach((id, i) => {
        const spec = template.composer.stories[i], has = (k) => !!model.articles.get(id).photos[k];
        spec.blocks = (spec.blocks ?? []).flatMap((b) => {
          if (Number.isInteger(b.photo) && !has(b.photo)) return [];
          if (!b.photos || b.photos.every(has)) return [b];
          const left = b.photos.filter(has);
          return left.length > 1 ? [{ ...b, photos: left }] : left.length ? [{ kind: 'photo', photo: left[0], col: b.col ?? 1, span: Math.min(2, b.span ?? 2), at: b.at ?? 'bottom' }] : [];
        });
      });
      return { ...p, template };
    }) };
    next = settle(next, bare, tools);
  }
  if (lost.length) next = mendCover(next, null, true);
  return { model: next, numbers };
}
