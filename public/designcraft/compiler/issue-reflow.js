import { compileIssue } from './issue-compiler.js';
import { composeSource } from './markdown-story.js';
import { clone } from './native-doc.js';
import { photoSizes, PRINT_PPI } from './photo-fit.js';
import { CompileError } from './page-compiler.js';

const BODY_GAP = 8;
const MIN_BODY_HEIGHT = 48;
const MIN_PHOTO_SIDE = 72;
const articleRoles = new Set(['headline', 'byline', 'body', 'photo', 'caption', 'wrap']);
const enabled = (slot) => slot.enabled !== false;
const overlapsX = (a, b) => a[0] < b[2] && b[0] < a[2];
const intersects = (a, b) => overlapsX(a, b) && a[1] < b[3] && b[1] < a[3];
const bodies = (template) => template.slots.filter((slot) => enabled(slot) && slot.role === 'body');
const photos = (template) => template.slots.filter((slot) => enabled(slot) && slot.role === 'photo');
const round = (n) => Math.round(n * 100) / 100;

function growBody(template, bottom) {
  const next = clone(template);
  for (const body of bodies(next)) {
    // Wrapped artwork can intersect the existing frame deliberately. Only
    // objects below its current bottom restrict adding more room.
    const obstacles = next.slots.filter((slot) => slot !== body && enabled(slot) &&
      overlapsX(slot.rect, body.rect) && slot.rect[1] >= body.rect[3]);
    const floor = Math.min(bottom, ...obstacles.map((slot) => slot.rect[1] - BODY_GAP));
    body.rect[3] = Math.max(body.rect[3], floor);
  }
  return next;
}

function selectedPhotoIndexes(template) {
  let next = 0;
  return photos(template).flatMap((slot) => {
    if (slot.asset && slot.photoIndex === undefined) return [];
    const index = slot.photoIndex ?? next;
    if (!slot.asset) next = index + 1;
    return [index];
  });
}

function resizeLead(template, delta, bottom) {
  const next = clone(template);
  const images = photos(next);
  if (images.length !== 1 || next.slots.some((slot) => slot.role === 'wrap')) return null;
  const photo = images[0];
  const captions = next.slots.filter((slot) => enabled(slot) && slot.role === 'caption' &&
    (slot.photoSlotId === photo.id || (!slot.photoSlotId && overlapsX(slot.rect, photo.rect) &&
      slot.rect[1] >= photo.rect[3] - 1 && slot.rect[1] < photo.rect[3] + 18)));
  const photoBottom = photo.rect[3], photoRight = photo.rect[2];
  const stackBottom = Math.max(photoBottom, ...captions.map((s) => s.rect[3]));
  const moving = bodies(next).filter((slot) => overlapsX(slot.rect, photo.rect) &&
    slot.rect[1] >= stackBottom - 1 && slot.rect[1] <= stackBottom + 22);
  if (photo.rect[3] + delta - photo.rect[1] < Math.max(MIN_PHOTO_SIDE, (photoBottom - photo.rect[1]) * 0.58)) return null;
  const fixed = next.slots.filter((slot) => enabled(slot) && slot !== photo &&
    !captions.includes(slot) && !moving.includes(slot) && slot.role !== 'body');
  photo.rect[3] += delta;
  for (const caption of captions) {
    caption.rect[1] += delta;
    caption.rect[3] += delta;
  }
  for (const body of moving) {
    const before = body.rect[1];
    body.rect[1] += delta;
    for (const adjacent of bodies(next)) {
      if (adjacent !== body && overlapsX(adjacent.rect, body.rect) &&
          adjacent.rect[1] < before && before - adjacent.rect[3] >= 0 &&
          before - adjacent.rect[3] <= 24) {
        adjacent.rect[3] += delta;
      }
    }
  }
  const beside = bodies(next).filter((body) => body.rect[0] >= photoRight &&
    body.rect[0] - photoRight <= 36 && body.rect[1] < photoBottom && body.rect[3] > photo.rect[1]);
  if (beside.length) {
    const width = photoRight - photo.rect[0], ratio = (photo.rect[3] - photo.rect[1]) / (photoBottom - photo.rect[1]);
    const shift = round(Math.max(MIN_PHOTO_SIDE, width * ratio) - width);
    if (beside.some((body) => body.rect[2] - body.rect[0] - shift < (body.columns ?? 1) * 126)) return null;
    photo.rect[2] += shift;
    for (const caption of captions) if (Math.abs(caption.rect[2] - photoRight) < 2) caption.rect[2] += shift;
    for (const body of beside) body.rect[0] += shift;
    for (const body of moving) if (Math.abs(body.rect[2] - photoRight) <= 12) body.rect[2] += shift;
  }
  const changed = [photo, ...captions, ...moving];
  if (changed.some((slot) => slot.rect[3] > bottom || fixed.some((other) => intersects(slot.rect, other.rect))) ||
      bodies(next).some((slot) => slot.rect[3] - slot.rect[1] < MIN_BODY_HEIGHT)) return null;
  if (delta > 0 && !moving.length && bodies(next).some((slot) => intersects(photo.rect, slot.rect))) return null;
  return next;
}

function photoRow(template, indexes, article, sizes, gutter, heightLimit) {
  if (!indexes.length || template.slots.some((slot) => slot.role === 'wrap')) return null;
  const next = clone(template);
  const regions = bodies(next).sort((a, b) => (b.rect[2] - b.rect[0]) - (a.rect[2] - a.rect[0]) || b.rect[3] - a.rect[3]);
  const images = indexes.map((index) => {
    const photo = article.photos[index], size = sizes.get(photo.path);
    const credit = photo.credit?.trim();
    const caption = (photo.captionText ?? photo.caption)?.trim();
    return { index, size, caption, credit };
  });
  const captionHeight = Math.max(...images.map(({ caption, credit }) => (caption ? 24 : 0) + (credit ? 13 : 0)));
  const aspects = images.map(({ size }) => size.width / size.height);
  for (const body of regions) {
    const availableWidth = body.rect[2] - body.rect[0] - (images.length - 1) * gutter;
    const height = Math.min(heightLimit, ...images.map(({ size }) => size.height * 72 / PRINT_PPI),
      availableWidth / aspects.reduce((sum, width) => sum + width, 0),
      body.rect[3] - body.rect[1] - captionHeight - 2 * BODY_GAP - MIN_BODY_HEIGHT);
    if (height < MIN_PHOTO_SIDE || aspects.some((aspect) => height * aspect < MIN_PHOTO_SIDE)) continue;
    const y = round(body.rect[3] - captionHeight - height);
    const band = [body.rect[0], y, body.rect[2], body.rect[3]];
    if (next.slots.some((slot) => slot !== body && enabled(slot) && intersects(band, slot.rect))) continue;
    body.rect[3] = y - BODY_GAP;
    let x = body.rect[0];
    for (const [i, { index, caption, credit }] of images.entries()) {
      const id = 'reflow-photo-' + index, right = round(x + height * aspects[i]), imageBottom = round(y + height);
      next.slots.push({ id, articleIndex: 0, photoIndex: index, role: 'photo', rect: [x, y, right, imageBottom], fit: 'contain' });
      let top = imageBottom + 2;
      for (const [part, value, lines] of [['caption', caption, 22], ['credit', credit, 11]]) {
        if (!value) continue;
        next.slots.push({ id: id + '-' + part, role: 'caption', articleIndex: 0, photoIndex: index, photoSlotId: id,
          captionPart: part, rect: [x, top, right, top + lines] });
        top += lines + 2;
      }
      x = right + gutter;
    }
    next.photoCount = photos(next).length;
    return next;
  }
  return null;
}

function withoutStory(template) {
  const next = { ...template, kind: 'custom', name: 'Open editorial space', storyCount: 0, photoCount: 0,
    slots: template.slots.filter((slot) => !articleRoles.has(slot.role) && slot.id !== 'continued-from') };
  delete next.bodyFlows;
  delete next.reservationLayout;
  return next;
}

function widerLowerColumns(template, headings, library, gutter) {
  const lead = photos(template)[0];
  if (!lead) return null;
  const body = bodies(template).find((slot) => (slot.columns ?? 1) >= 3 &&
    slot.rect[1] >= lead.rect[3] && slot.rect[2] - slot.rect[0] >= library.page.width * 0.75);
  if (!body) return null;
  const width = body.rect[2] - body.rect[0];
  const columnWidth = (count) => (width - (count - 1) * gutter) / count;
  const house = library.designs?.[template.design]?.styles;
  const needsWidth = headings.some(({ text, style }) => {
    const size = template.articleParagraphStyles?.[style]?.size ?? house?.[style]?.size ?? 10;
    const estimate = [...text].length * size * 0.5;
    return estimate > columnWidth(body.columns) && estimate <= columnWidth(body.columns - 1);
  });
  if (!needsWidth) return null;
  const next = clone(template);
  next.slots.find((slot) => slot.id === body.id).columns--;
  return next;
}

function keepMeasuredReservations(template, previousLayout, blocks = []) {
  if (!previousLayout && !blocks.length) return template;
  const blockSlots = new Set(blocks.flatMap((block) => [block.id, block.id + '-background']));
  const sourceSlots = template.slots.filter((slot) => !blockSlots.has(slot.id) && !slot.id.startsWith('studio-reservation-'));
  return { ...template, reservationLayout: { reservationOnly: true, measured: true, signature: '', sourceSlots,
    regions: bodies(template).map((slot) => slot.rect) } };
}

/** Fit existing, editable story pages using the current type and whole-story native preflight. */
export async function reflowIssue(options) {
  const issue = clone(options.issue);
  const originalPlan = issue.layoutPlan;
  const templates = new Map(options.library.templates.map((template) => [template.id, template]));
  const protectedIds = new Set(options.protectedPageIds ?? []);
  const flows = originalPlan.articleFlows ??= {};
  const changes = [];
  const gutter = options.library.page.gutter ?? 12;
  const bottom = options.library.page.height - Math.max(options.library.page.margin ?? 36, 48);
  const sizes = options.fitPhotos === false ? new Map() : await photoSizes(issue.articles, options.loadMedia);

  async function fits(article, candidate) {
    const pages = candidate.map((_, index) => ({ id: 'reflow-' + index, templateId: 'trial-' + index,
      pageNumber: index + 1, articleIds: [article.id] }));
    const articleFlows = pages.length > 1 ? { [article.id]: { pageIds: pages.map((p) => p.id) } } : {};
    const trialTemplates = candidate.map(({ art, ...template }, index) => ({ ...template, id: pages[index].templateId,
      slots: template.slots.filter((slot) => articleRoles.has(slot.role)) }));
    try {
      await compileIssue({ ...options, library: { ...options.library, templates: trialTemplates },
        issue: { schemaVersion: issue.schemaVersion, issue: issue.issue, articles: [article], layoutPlan: { pages, articleFlows } },
        booklet: false, layoutOnly: true, onProgress: undefined });
      return true;
    } catch (error) {
      if (!(error instanceof CompileError)) throw error;
      return false;
    }
  }

  async function balanceLastContinuation(article, chain) {
    if (chain.length < 2) return;
    const last = chain.at(-1), [body, ...extra] = bodies(last);
    if (!body || extra.length || (body.columns ?? 1) < 2 || last.slots.some((slot) => slot.role === 'wrap')) return;
    let min = Math.ceil(body.rect[1] + MIN_BODY_HEIGHT), max = Math.floor(body.rect[3]);
    let balanced = last;
    // Find enough depth for the final page with the same column widths.
    // This avoids a few trailing words stranded at the top of the last column.
    while (max - min > 6) {
      const middle = Math.floor((min + max) / 2), trial = clone(last);
      bodies(trial)[0].rect[3] = middle;
      if (await fits(article, [...chain.slice(0, -1), trial])) {
        balanced = trial;
        max = middle;
      } else min = middle;
    }
    chain[chain.length - 1] = balanced;
  }

  for (const article of issue.articles) {
    const pages = originalPlan.pages.filter((page) => page.kind !== 'cover' && templates.get(page.templateId)?.kind !== 'cover' &&
      page.articleIds?.includes(article.id));
    if (!pages.length || pages.some((page) => page.mode === 'preserve' || page.locked || protectedIds.has(page.id) ||
      page.articleIds.length !== 1 || templates.get(page.templateId)?.source ||
      templates.get(page.templateId)?.kind !== 'story')) continue;
    options.onProgress?.({ stage: 'reflow', title: article.title });
    const before = pages.map((page) => templates.get(page.templateId));
    let fitted = before.map((template) => growBody(template, bottom));
    const lastPhotoPage = before.findLastIndex((template) => photos(template).length);
    const minimum = Math.max(1, lastPhotoPage + 1);
    let checked = false;
    for (let count = minimum; count <= before.length && !checked; count++) {
      const prefix = fitted.slice(0, count);
      if (await fits(article, prefix)) {
        fitted = prefix;
        checked = true;
        break;
      }
      // Give the lead photo a little less depth when that frees an entire
      // continuation. Article type and the chosen photo stay in the layout.
      for (const reduction of [36, 72, 108, 144, 180]) {
        const lead = resizeLead(prefix[0], -reduction, bottom);
        if (!lead) continue;
        const trial = [lead, ...prefix.slice(1)];
        if (await fits(article, trial)) {
          fitted = trial;
          checked = true;
          break;
        }
      }
    }
    if (!checked) continue;

    const used = new Set(fitted.flatMap(selectedPhotoIndexes));
    const available = (article.photos ?? []).map((_, index) => index)
      .filter((index) => sizes.has(article.photos[index].path) && !used.has(index));
    let added = 0, enlarged = false;
    for (const [index, template] of fitted.entries()) {
      if (options.fitPhotos === false) break;
      if (!available.length) break;
      let best = null, count = 0;
      for (let size = Math.min(available.length, 3); size >= 1; size--) {
        for (const height of [150, 100]) {
          best = photoRow(template, available.slice(0, size), article, sizes, gutter, height);
          if (best && await fits(article, fitted.map((t, i) => i === index ? best : t))) {
            count = size;
            break;
          }
        }
        if (count) break;
      }
      if (count) {
        fitted[index] = best;
        available.splice(0, count);
        added += count;
      }
    }
    if (!added && options.fitPhotos !== false && fitted.length === pages.length &&
        (article.photos?.length ?? 0) === 1 && photos(fitted[0]).length === 1) {
      for (const growth of [72, 36]) {
        const lead = resizeLead(fitted[0], growth, bottom);
        if (lead && await fits(article, [lead, ...fitted.slice(1)])) {
          fitted[0] = lead;
          enlarged = true;
          break;
        }
      }
    }

    const rich = composeSource(article.body, article.bodyFormat ?? 'markdown', options.markdownit);
    const encoded = new TextEncoder().encode(rich.text), decoder = new TextDecoder();
    const headings = rich.paragraphs.filter((paragraph) => paragraph.style.startsWith('OTE Heading '))
      .map(({ start, end, style }) => ({ text: decoder.decode(encoded.subarray(start, end)), style }));
    if (headings.length) {
      for (const [index, template] of fitted.entries()) {
        const wider = widerLowerColumns(template, headings, options.library, gutter);
        if (!wider) continue;
        for (const candidate of [wider, resizeLead(wider, -36, bottom)].filter(Boolean)) {
          if (await fits(article, fitted.map((current, i) => i === index ? candidate : current))) {
            fitted[index] = candidate;
            break;
          }
        }
      }
    }
    await balanceLastContinuation(article, fitted);

    const removed = pages.slice(fitted.length);
    if (!removed.length && !added && !enlarged && fitted.every((template, i) =>
      JSON.stringify(template) === JSON.stringify(before[i]))) continue;
    for (const [index, page] of pages.entries()) {
      const template = fitted[index] ?? withoutStory(before[index]);
      const next = keepMeasuredReservations(template, before[index].reservationLayout, options.pageBlocks?.[page.id]);
      // Recipes can reuse a pattern. A reflow keeps each page's measured
      // geometry independent from the other pages that use that pattern.
      if (originalPlan.pages.some((other) => other !== page && other.templateId === page.templateId)) {
        next.id = page.templateId + '@reflow-' + page.pageNumber;
        page.templateId = next.id;
      }
      templates.set(page.templateId, next);
      if (index >= fitted.length) {
        page.articleIds = [];
        page.kind = next.kind;
      }
    }
    if (fitted.length > 1) flows[article.id] = { ...flows[article.id], pageIds: pages.slice(0, fitted.length).map((p) => p.id) };
    else delete flows[article.id];
    changes.push({ articleId: article.id, title: article.title, removed: removed.map((p) => p.pageNumber), added, enlarged });
  }
  return { issue, library: { ...options.library, templates: [...templates.values()] }, changes };
}
