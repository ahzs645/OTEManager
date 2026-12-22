// Artwork and shapes the printed sections were made of, taken from the original pages by
// tools/designcraft/extract-section-art.py. Sizes are the printed ones, in points.
const FOLDER = 'assets/sections/';
const art = (file, label, width, pixels, extra = {}) => ({ asset: FOLDER + file, label, width, pixels, height: width * pixels[1] / pixels[0], ...extra });

/** The printed note papers. */
export const NOTE_COLOURS = { 'OTE Mint': { model: 'rgb', r: 0.89, g: 0.94, b: 0.82 }, 'OTE Cream': { model: 'rgb', r: 1, g: 0.984, b: 0.95 } };

export const SECTION_ART = {
  'torn-paper': art('torn-paper.png', 'Torn paper, for behind a heading', 686, [2146, 635], { crop: 'bottom' }),
  mascot: art('mascot.png', 'The axe-carrying page', 74, [309, 228]),
  podium: art('podium.png', 'Press briefing podium', 156, [974, 949]),
  hand: art('hand.png', 'Raised hand', 47, [296, 854]),
  tape: art('tape.png', 'Black tape', 80, [333, 59]),
  creases: art('creases.png', 'Crumpled paper, for behind a note', 215, [893, 387], { cover: true }),
};

/** Portraits as they were printed. `scene` is the same sitting with its background. */
export const PRINTED_PORTRAITS = {
  [FOLDER + 'president-2025.png']: { label: 'Interim president, cut-out (October 2025)', printed: 'October 2025', ratio: 552 / 617, pixels: [552, 617], scene: FOLDER + 'president-2025-scene.jpg' },
  [FOLDER + 'president-2025-scene.jpg']: { label: 'Interim president, photograph (December 2025)', printed: 'December 2025', ratio: 1134 / 580, pixels: [1134, 580] },
  [FOLDER + 'president-2024.png']: { label: 'President, cut-out (2024–25 issues)', printed: '2024–25', ratio: 513 / 518, pixels: [513, 518] },
};
export const DEFAULT_PORTRAIT = FOLDER + 'president-2025.png';

/**
 * Bubbles as they were drawn. `size` is the printed one and `inset` the room the words keep from each
 * edge. A bubble grows from its middle, so its corners, slants and tail never stretch.
 */
export const BUBBLES = {
  'slant-left': { label: 'Slanted, tail at the left', size: [203.1, 104.8], inset: [18, 22, 38, 36], line: 1, fill: 'paper',
    body: [[0, 11], [203.1, 0], [187.7, 95], [17.1, 80]], tail: [[15.5, 75.7], [21.7, 104.8], [33.8, 71.6]] },
  'slant-right': { label: 'Slanted, tail at the right', size: [231.3, 115.5], inset: [23, 34, 36, 34], fill: 'accent',
    body: [[0, 0], [231.3, 12], [212, 88.1], [17.6, 104.6]], tail: [[192.3, 78.9], [213.2, 83.4], [205.9, 115.5]] },
  'hand-left': { label: 'Drawn by hand, tail at the left', size: [300.5, 125.7], inset: [22, 28, 26, 40], line: 1, ink: '[Black]', fill: 'paper',
    body: [[21.0, 125.7], [25.3, 97.6], [26.7, 24.8], [179.4, 9.8], [291.4, 39.4], [260.3, 106.6], [69.5, 107.3], [39.4, 106.0]],
    curve: [[null, null], [null, [25.3, 97.6]], [[0.0, 45.6], [53.3, 3.9]], [[145.2, 9.8], [213.7, 9.8]], [[289.6, 0.0], [293.2, 78.9]], [[300.5, 104.0], [220.2, 109.3]], [[90.2, 106.6], [48.7, 108.0]], [[39.4, 106.0], null]] },
  'hand-right': { label: 'Drawn by hand, tail at the right', size: [254.4, 118.2], inset: [24, 24, 30, 24], line: 1, ink: '[Black]', fill: 'paper',
    body: [[244.8, 111.2], [238.1, 85.2], [229.2, 17.0], [96.0, 17.9], [2.7, 56.7], [36.6, 116.8], [201.1, 98.7], [226.9, 94.5]],
    curve: [[null, null], [null, [238.1, 85.2]], [[254.4, 33.9], [203.9, 0.0]], [[125.5, 14.6], [66.4, 21.3]], [[0.0, 19.5], [5.3, 93.9]], [[1.8, 118.2], [71.5, 115.3]], [[183.2, 100.1], [219.1, 97.3]], [[226.9, 94.5], null]] },
};
