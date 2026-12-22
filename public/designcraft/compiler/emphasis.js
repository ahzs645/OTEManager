// Headline emphasis: some words of a headline in their own colour or size.
const ALLOWED = new Set(['fill', 'size', 'tracking', 'capitalization']);

/**
 * Character ranges the rules select: words [from, from + words) of the text, each with its character
 * attributes. Rules that match no words are skipped; unsupported attributes are refused.
 */
export function emphasisRanges(text, emphasis) {
  if (emphasis === undefined || emphasis === null) return [];
  if (!Array.isArray(emphasis) || emphasis.length > 8) throw new Error('Headline emphasis takes up to eight rules');
  const words = [...text.matchAll(/\S+/g)];
  return emphasis.flatMap((rule) => {
    const chars = rule?.chars;
    if (!chars || typeof chars !== 'object' || Object.keys(chars).some((key) => !ALLOWED.has(key))) throw new Error('Headline emphasis supports fill, size, tracking and capitalization');
    if (chars.size !== undefined && !(chars.size >= 4 && chars.size <= 144)) throw new Error('Typography values exceed supported bounds');
    const from = Math.max(0, rule.from ?? 0), last = words[Math.min(words.length, from + (rule.words ?? 1)) - 1];
    if (!words[from] || !last || last.index < words[from].index) return [];
    return [{ start: words[from].index, end: last.index + last[0].length, chars: { ...chars } }];
  });
}
