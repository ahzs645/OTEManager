// The page patterns the live view offers: how a story's photos sit against its columns.
// Each entry builds the `blocks` of a composer spec (layout-composer.js); `suits` ranks it for the
// photos' shapes. Named after what an editor sees. Most come from the printed October 16, 2025 issue.
import { photosOf } from './layout-composer.js';

const photo = (index, col, span, at, extra) => ({ kind: 'photo', photo: index, col, span, at, ...extra });
const wide = (a) => (a >= 1.25 ? 0 : a >= 1 ? 1 : 3), tall = (a) => (a <= 0.95 ? 0 : a <= 1.2 ? 1 : 2.5), any = () => 0.4;

/** One-story patterns by photo count. `fit(aspects)` is a penalty: 0 suits these shapes well. */
export const PATTERNS = [
  { key: 'text', name: 'Text only', photos: 0, fit: () => 0, blocks: () => [] },
  { key: 'hero-bottom', name: 'Wide photo across the foot', photos: 1, fit: ([a]) => wide(a), blocks: () => [photo(0, 0, 9, 'bottom')] },
  { key: 'hero-top', name: 'Wide photo under the headline', photos: 1, fit: ([a]) => wide(a) + 0.3, blocks: () => [photo(0, 0, 9, 'top')] },
  { key: 'inset-right', name: 'Large photo under columns 2 and 3', photos: 1, fit: ([a]) => (a < 1.7 ? 0 : 1), blocks: () => [photo(0, 1, 2, 'bottom')] },
  { key: 'inset-left', name: 'Large photo under columns 1 and 2', photos: 1, fit: ([a]) => (a < 1.7 ? 0.2 : 1.2), blocks: () => [photo(0, 0, 2, 'bottom')] },
  { key: 'inset-top-right', name: 'Large photo at the top right', photos: 1, fit: ([a]) => (a < 1.8 ? 0.3 : 1), blocks: () => [photo(0, 1, 2, 'top')] },
  { key: 'inset-top-left', name: 'Large photo at the top left', photos: 1, fit: ([a]) => (a < 1.8 ? 0.5 : 1.2), blocks: () => [photo(0, 0, 2, 'top')] },
  { key: 'column-top', name: 'Photo at the top of the last column', photos: 1, fit: ([a]) => tall(a) + 0.2, blocks: () => [photo(0, 2, 1, 'top')] },
  { key: 'column-bottom', name: 'Photo at the foot of the last column', photos: 1, fit: ([a]) => tall(a) + 0.4, blocks: () => [photo(0, 2, 1, 'bottom')] },
  { key: 'column-middle', name: 'Photo inside the middle column', photos: 1, fit: ([a]) => tall(a) + 0.6, blocks: () => [photo(0, 1, 1, 'middle')] },
  { key: 'column-first', name: 'Photo at the foot of the first column', photos: 1, fit: ([a]) => tall(a) + 0.7, blocks: () => [photo(0, 0, 1, 'bottom')] },

  { key: 'stagger', name: 'Two photos, stepped', photos: 2, fit: ([a, b]) => wide(a) + wide(b), blocks: () => [{ kind: 'stagger', photos: [0, 1], at: 'bottom' }] },
  { key: 'stagger-mirror', name: 'Two photos, stepped from the right', photos: 2, fit: ([a, b]) => wide(a) + wide(b) + 0.2, blocks: () => [{ kind: 'stagger', photos: [0, 1], at: 'bottom', mirror: true }] },
  { key: 'pair-bottom', name: 'Two photos side by side at the foot', photos: 2, fit: ([a, b]) => any(a) + Math.abs(Math.log(a / b)) * 0.8, blocks: () => [{ kind: 'row', photos: [0, 1], at: 'bottom' }] },
  { key: 'pair-top', name: 'Two photos side by side under the headline', photos: 2, fit: ([a, b]) => 0.7 + Math.abs(Math.log(a / b)) * 0.8, blocks: () => [{ kind: 'row', photos: [0, 1], at: 'top' }] },
  { key: 'pair-wide-gap', name: 'Two upright photos with one caption', photos: 2, fit: ([a, b]) => tall(a) + tall(b), blocks: () => [{ kind: 'row', photos: [0, 1], at: 'bottom', gap: 40, shared: true, align: 'columns' }] },
  { key: 'frame-two', name: 'Column photo at the top, wide photo at the foot', photos: 2, fit: ([a, b]) => tall(a) + wide(b), blocks: () => [photo(0, 2, 1, 'top'), photo(1, 0, 9, 'bottom')] },
  { key: 'diagonal', name: 'Two photos on the diagonal', photos: 2, fit: ([a, b]) => tall(a) * 0.6 + tall(b) * 0.6 + 0.3, blocks: () => [photo(0, 2, 1, 'top'), photo(1, 0, 1, 'bottom')] },
  { key: 'big-and-small', name: 'Large photo with a small one above', photos: 2, fit: ([a, b]) => tall(b) * 0.5 + (a < 1.8 ? 0.3 : 1), blocks: () => [photo(1, 2, 1, 'top'), photo(0, 0, 2, 'bottom')] },
  { key: 'column-stack', name: 'Two photos in the last column', photos: 2, fit: ([a, b]) => 0.8 + tall(a) * 0.3 + tall(b) * 0.3, blocks: () => [photo(0, 2, 1, 'top'), photo(1, 2, 1, 'bottom')] },

  { key: 'strip', name: 'Three photos, one per column, ragged', photos: 3, fit: (a) => a.slice(0, 3).reduce((n, v) => n + tall(v) * 0.5, 0), blocks: () => [{ kind: 'row', photos: [0, 1, 2], at: 'bottom', align: 'columns', ragged: true }] },
  { key: 'strip-even', name: 'Row of three photos at the foot', photos: 3, fit: () => 0.5, blocks: () => [{ kind: 'row', photos: [0, 1, 2], at: 'bottom' }] },
  { key: 'frame-three', name: 'Three photos around the text', photos: 3, fit: ([a, b, c]) => tall(a) * 0.5 + wide(b) + tall(c) * 0.5, blocks: () => [photo(0, 2, 1, 'top'), photo(1, 0, 2, 'bottom'), photo(2, 2, 1, 'bottom')] },
  { key: 'hero-and-pair', name: 'Wide photo above, two at the foot', photos: 3, fit: ([a]) => wide(a) + 0.5, blocks: () => [photo(0, 0, 9, 'top'), { kind: 'row', photos: [1, 2], at: 'bottom' }] },
  { key: 'column-trio', name: 'Three photos down the last column', photos: 3, fit: () => 1.2, blocks: () => [photo(0, 2, 1, 'top'), photo(1, 2, 1, 'middle'), photo(2, 2, 1, 'bottom')] },

  { key: 'grid-four', name: 'Four photos: a pair above, a pair below', photos: 4, fit: () => 0.6, blocks: () => [{ kind: 'row', photos: [0, 1], at: 'top' }, { kind: 'row', photos: [2, 3], at: 'bottom' }] },
  { key: 'strip-four', name: 'Wide photo above a row of three', photos: 4, fit: ([a]) => wide(a) + 0.6, blocks: () => [photo(0, 0, 9, 'top'), { kind: 'row', photos: [1, 2, 3], at: 'bottom' }] },
];
export const patternByKey = (key) => PATTERNS.find((p) => p.key === key) ?? null;

/** Match photos to a pattern's places: every order of the first few photos, best shape first. */
function assignment(pattern, aspects) {
  const n = pattern.photos;
  if (n < 2 || aspects.length < 2) return aspects.map((_, i) => i).slice(0, n);
  let best = null;
  const visit = (chosen) => {
    if (chosen.length === n) { const score = pattern.fit(chosen.map((i) => aspects[i])) + chosen.reduce((s, i, k) => s + (i === k ? 0 : 0.06), 0); if (!best || score < best.score) best = { score, chosen: [...chosen] }; return; }
    for (let i = 0; i < Math.min(aspects.length, 5); i++) if (!chosen.includes(i)) visit([...chosen, i]);
  };
  visit([]);
  return best.chosen;
}
const remap = (blocks, order) => blocks.map((b) => ({ ...b, ...(b.photo !== undefined ? { photo: order[b.photo] } : {}), ...(b.photos ? { photos: b.photos.map((i) => order[i]) } : {}) }));

/**
 * The patterns an article's photos can fill, best suited first: [{key, name, blocks, photos, penalty}].
 * `available` are the photo indexes this page may use (a continuation has only what earlier pages left).
 */
export function patternsFor(article, sizeOf, { available = null, maximum = 4 } = {}) {
  const all = photosOf(article), usable = (available ?? all.map((_, i) => i)).filter((i) => all[i]);
  const aspects = usable.map((i) => { const size = sizeOf(all[i].photo); return size ? size.width / size.height : 1.4; });
  return PATTERNS.filter((p) => p.photos <= Math.min(maximum, usable.length)).map((pattern) => {
    const order = assignment(pattern, aspects), blocks = remap(remap(pattern.blocks(), order), usable);
    // Leaving photos out is allowed but never preferred.
    return { key: pattern.key, name: pattern.name, blocks, photos: order.map((i) => usable[i]), penalty: pattern.fit(order.map((i) => aspects[i])) + (usable.length - pattern.photos) * (pattern.photos ? 0.5 : 1.4) };
  }).sort((a, b) => a.penalty - b.penalty);
}

export const ARRANGEMENTS = {
  2: [{ key: 'stack', name: 'One above the other' }, { key: 'two-one', name: 'Two columns and one' }, { key: 'one-two', name: 'One column and two' }, { key: 'halves', name: 'Side by side' }],
  3: [{ key: 'stack', name: 'Three down the page' }, { key: 'lead-pair', name: 'A lead with two below' }, { key: 'thirds', name: 'One per column' }],
};
/** Default treatment of a story in a design. */
export const defaultSpec = (style = {}) => ({ headline: { ...(style.font ? { font: style.font } : {}) }, byline: { place: 'row', ...(style.byline ? { look: style.byline } : {}) }, ...(style.body ? { body: style.body } : {}), ...(style.caption ? { caption: style.caption } : {}), blocks: [] });
