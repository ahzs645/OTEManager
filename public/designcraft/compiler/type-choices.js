// The faces an editor can choose for a headline, byline, pull quote, section or story. Every one is
// bundled, so the page view, the PDF and the InDesign file set the same face.
export const FONT_CHOICES = [
  { key: 'salted', label: 'Salted', note: 'Handwritten', family: 'Salted', face: 'Regular', scale: 1.1 },
  { key: 'caveat', label: 'Caveat Brush', note: 'Brush, open licence', family: 'Caveat Brush', face: 'Regular', scale: 1.12 },
  { key: 'barlow-black', label: 'Barlow Black', note: 'House headline', family: 'Barlow', face: 'Black' },
  { key: 'barlow-extra', label: 'Barlow ExtraBold', family: 'Barlow', face: 'ExtraBold' },
  { key: 'barlow-semi', label: 'Barlow SemiBold', family: 'Barlow', face: 'SemiBold' },
  { key: 'helvetica-black', label: 'Helvetica Condensed Black', family: 'Helvetica Neue', face: 'Condensed Black' },
  { key: 'helvetica-condensed', label: 'Helvetica Condensed Bold', family: 'Helvetica Neue', face: 'Condensed Bold' },
  { key: 'helvetica-bold', label: 'Helvetica Bold', family: 'Helvetica Neue', face: 'Bold' },
  { key: 'helvetica', label: 'Helvetica', family: 'Helvetica Neue', face: 'Regular' },
  { key: 'helvetica-medium', label: 'Helvetica Medium', family: 'Helvetica Neue', face: 'Medium' },
  { key: 'helvetica-italic', label: 'Helvetica Italic', family: 'Helvetica Neue', face: 'Italic' },
  { key: 'serif-bold', label: 'Source Serif Bold', family: 'Source Serif 4', face: 'Bold' },
  { key: 'serif', label: 'Source Serif', family: 'Source Serif 4', face: 'Regular' },
  { key: 'serif-italic', label: 'Source Serif Italic', family: 'Source Serif 4', face: 'Italic' },
  { key: 'source-sans', label: 'Source Sans Bold', family: 'Source Sans 3', face: 'Bold' },
  { key: 'mono', label: 'JetBrains Mono', family: 'JetBrains Mono', face: 'Regular', scale: 0.88 },
];
export const fontChoice = (key) => FONT_CHOICES.find((f) => f.key === key) ?? null;
/** Character attributes for a chosen face; nothing for the design's own. */
export const fontChars = (key) => { const f = fontChoice(key); return f ? { fontFamily: f.family, fontStyle: f.face } : {}; };

/** Faces with the bold and italic a story's text needs. */
export const BODY_FONTS = [
  { key: 'serif', label: 'Source Serif', family: 'Source Serif 4', face: 'Regular' },
  { key: 'helvetica', label: 'Helvetica', family: 'Helvetica Neue', face: 'Regular' },
];
export const bodyFontChars = (key) => { const f = BODY_FONTS.find((x) => x.key === key); return f ? { fontFamily: f.family, fontStyle: f.face } : {}; };

/** Chosen faces that a classic page packages only when it uses them. */
export const CHOICE_FONTS = new Set(['Barlow', 'Caveat Brush', 'Helvetica Neue']);
