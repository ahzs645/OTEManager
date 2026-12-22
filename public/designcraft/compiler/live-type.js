// Typography for the live page view: which open face each frame prints in, its metrics and its
// colour. The rules are buildPage's (page-compiler.js) for a portable build, so Pretext measures
// the same faces, sizes and leading the DesignCraft engine sets.
import { designFontMapper } from './page-compiler.js';

/** family|face → [font file, typographic ascent, descent, cap height], the last three per em (OS/2 table). */
export const LIVE_FACES = {
  'Barlow|Black': ['Barlow-Black.ttf', 1, 0.2, 0.7],
  'Barlow|ExtraBold': ['Barlow-ExtraBold.ttf', 1, 0.2, 0.7],
  'Barlow|SemiBold': ['Barlow-SemiBold.ttf', 1, 0.2, 0.7],
  'Caveat Brush|Regular': ['CaveatBrush-Regular.ttf', 0.96, 0.3, 0.66],
  'Helvetica Neue|Regular': ['HelveticaNeue-Roman.otf', 0.714, 0.198, 0.714],
  'Helvetica Neue|Bold': ['HelveticaNeueBold.ttf', 0.975, 0.218, 0.714],
  'Helvetica Neue|Bold Italic': ['HelveticaNeueBoldItalic.ttf', 0.975, 0.218, 0.714],
  'Helvetica Neue|Condensed Black': ['HelveticaNeueCondensedBlack.ttf', 0.972, 0.23, 0.714],
  'Helvetica Neue|Condensed Bold': ['HelveticaNeueCondensedBold.ttf', 0.961, 0.224, 0.714],
  'Helvetica Neue|Italic': ['HelveticaNeueItalic.ttf', 0.957, 0.215, 0.714],
  'Helvetica Neue|Medium': ['HelveticaNeueMedium.ttf', 0.952, 0.215, 0.714],
  'JetBrains Mono|Regular': ['JetBrainsMono-Regular.ttf', 1.02, 0.3, 0.73],
  'Salted|Regular': ['Salted-Regular.ttf', 0.8, 0.2, 0.735],
  'Source Sans 3|Bold': ['SourceSans3-Bold.ttf', 1, 0.326, 0.66],
  'Source Sans 3|Italic': ['SourceSans3-It.ttf', 1, 0.326, 0.66],
  'Source Sans 3|Regular': ['SourceSans3-Regular.ttf', 1, 0.326, 0.66],
  'Source Sans 3|Semibold': ['SourceSans3-Semibold.ttf', 1, 0.326, 0.66],
  'Source Serif 4|Bold': ['SourceSerif4-Bold.ttf', 1.036, 0.335, 0.67],
  'Source Serif 4|Bold Italic': ['SourceSerif4-BoldIt.ttf', 1.036, 0.335, 0.67],
  'Source Serif 4|Italic': ['SourceSerif4-It.ttf', 1.036, 0.335, 0.67],
  'Source Serif 4|Regular': ['SourceSerif4-Regular.ttf', 1.036, 0.335, 0.67],
  'TeX Gyre Heros|Bold': ['texgyreheros-bold.otf', 0.784, 0.216, 0.729],
  'TeX Gyre Heros|Bold Italic': ['texgyreheros-bolditalic.otf', 0.784, 0.216, 0.729],
  'TeX Gyre Heros|Italic': ['texgyreheros-italic.otf', 0.784, 0.216, 0.729],
  'TeX Gyre Heros|Regular': ['texgyreheros-regular.otf', 0.784, 0.216, 0.729],
  'TeX Gyre Heros Cn|Bold': ['texgyreheroscn-bold.otf', 0.793, 0.207, 0.718],
};
export const liveFontName = (file) => 'ote-live-' + file.replace(/\.\w+$/, '').replace(/\W/g, '-');

/** The metrics of a face; an unknown face falls back within its family, then to the body face. */
export function faceOf(family, face) {
  const key = LIVE_FACES[`${family}|${face}`] ? `${family}|${face}`
    : LIVE_FACES[`${family}|${/bold/i.test(face) ? 'Bold' : /ital/i.test(face) ? 'Italic' : 'Regular'}`] ? `${family}|${/bold/i.test(face) ? 'Bold' : /ital/i.test(face) ? 'Italic' : 'Regular'}`
      : Object.keys(LIVE_FACES).find((k) => k.startsWith(family + '|')) ?? 'Source Serif 4|Regular';
  const [file, ascent, descent, cap] = LIVE_FACES[key];
  return { file, name: liveFontName(file), ascent, descent, cap, exact: key === `${family}|${face}` };
}

const CLASSIC = {
  'OTE Headline': ['Source Sans 3', 'Bold', 24, 27], 'OTE Body': ['Source Serif 4', 'Regular', 10, 12],
  'OTE Byline': ['Source Sans 3', 'Semibold', 9, 11], 'OTE Caption': ['Source Sans 3', 'Regular', 8, 10],
  'OTE Label': ['Source Sans 3', 'Semibold', 12, 15], 'OTE Folio': ['Source Sans 3', 'Regular', 8, 10],
  'OTE Quote': ['Source Serif 4', 'Italic', 10, 12], 'OTE Code': ['JetBrains Mono', 'Regular', 9, 12],
};
for (let level = 1; level <= 6; level++) CLASSIC['OTE Heading ' + level] = ['Source Sans 3', 'Bold', 10, 12];
const ROLE_STYLE = { headline: 'OTE Headline', body: 'OTE Body', byline: 'OTE Byline', caption: 'OTE Caption', folio: 'OTE Folio', text: 'OTE Label', piece: 'OTE Label', ad: 'OTE Label' };

/** Every named style of a template's design, after font substitution, as buildPage declares them. */
export function pageStyles(template, library) {
  const design = template.design ? library.designs?.[template.design] ?? null : null;
  const mapFont = designFontMapper(design, 'portable', [], template);
  const styles = {};
  for (const [name, [family, face, size, leading]] of Object.entries(CLASSIC)) styles[name] = { family, face, size, leading, chars: {}, para: null };
  for (const [name, def] of Object.entries(design?.styles ?? {})) {
    const [family, face] = mapFont(def.fontFamily, def.fontStyle);
    styles[name] = { family, face, size: def.size, leading: def.leading, chars: def.chars ?? {}, para: def.para ?? {} };
  }
  for (const [name, override] of Object.entries(template.articleParagraphStyles ?? {})) {
    if (!styles[name]) continue;
    const [family, face] = mapFont(override.fontFamily, override.fontStyle);
    styles[name] = { ...styles[name], family, face, size: override.size ?? styles[name].size, leading: override.leading ?? styles[name].leading };
  }
  return { styles, mapFont, design };
}

const declared = (name, style) => ({ ...style, para: { spaceAfter: name === 'OTE Body' || name === 'OTE Quote' ? 4 : 0, hyphenate: name === 'OTE Body', ...style.para } });

/** The type a slot sets its text in: {family, face, size, leading, chars, para}. */
export function slotType(slot, sheet) {
  const { styles, mapFont } = sheet;
  let name = ROLE_STYLE[slot.role] ?? 'OTE Body', base;
  if (typeof slot.style === 'string') name = slot.style;
  if (slot.style && typeof slot.style === 'object') {
    const def = slot.style, [family, face] = def.portable ? [def.portable.fontFamily, def.portable.fontStyle ?? def.fontStyle] : mapFont(def.fontFamily, def.fontStyle);
    base = { family, face, size: def.size, leading: def.leading ?? def.size * 1.2, chars: { ...(def.chars ?? {}), ...(def.portable?.chars ?? {}), ...(slot.chars ?? {}) }, para: { ...(def.para ?? {}), ...(slot.para ?? {}) } };
    // An object style is a paragraph style of its own: the engine's defaults, not OTE Body's.
    base.para = { spaceAfter: 0, hyphenate: true, ...base.para };
    if (!slot.fontSize && !slot.leading) return base;
  } else base = styles[name] ?? styles['OTE Body'];
  const roleOnly = slot.role === 'text' && !slot.style && (slot.chars || slot.para);
  if (!slot.fontSize && !slot.leading && !roleOnly) return declared(name, base);
  const size = Number(slot.fontSize ?? base.size), leading = Number(slot.leading ?? (!slot.fontSize ? base.leading : size * 1.15));
  return { family: base.family, face: base.face, size, leading, chars: { ...base.chars, ...(slot.chars ?? {}) }, para: { spaceAfter: 0, hyphenate: true, ...(base.para ?? {}), ...(slot.para ?? {}) } };
}
export const namedType = (name, sheet) => declared(name, sheet.styles[name] ?? sheet.styles['OTE Body']);

const hex = (v) => Math.round(Math.max(0, Math.min(1, v)) * 255).toString(16).padStart(2, '0');
const BUILT_IN = { '[Black]': '#000000', '[Paper]': '#ffffff', 'OTE Green': '#2f6b3c', 'OTE Placeholder': '#d8e4dc', 'OTE Mint': '#e3f0d1', 'OTE Cream': '#fffbf2',
  // Process greens as the engine's PDF shows them; the plain conversion below is far too bright for these.
  'OTE 2025 Ink Green': '#185427', 'C=81 M=42 Y=91 K=41': '#28532f' };
/** Screen colour for a swatch name; an approximation, since presses and screens differ. */
export function swatchColour(name, design) {
  if (!name) return '#000000';
  if (BUILT_IN[name]) return BUILT_IN[name];
  const color = design?.swatches?.find((s) => s.name === name)?.color;
  if (!color) return '#000000';
  if (color.model === 'rgb') return '#' + hex(color.r) + hex(color.g) + hex(color.b);
  const { c = 0, m = 0, y = 0, k = 0 } = color;
  return '#' + hex((1 - c) * (1 - k)) + hex((1 - m) * (1 - k)) + hex((1 - y) * (1 - k));
}
/** A tint as it looks on paper: the colour thinned with white. */
export const mixWhite = (colour, tint = 1) => (tint >= 1 ? colour : '#' + [1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(colour.slice(i, i + 2), 16)) * tint).toString(16).padStart(2, '0')).join(''));
