// Liang hyphenation from a pattern file, with the engine's default limits (words of 5+ letters, two
// letters before and after the break). Breaks become soft hyphens, which Pretext uses only when a
// line needs one.
const SOFT = '\u00ad';

export function createHyphenator(patterns) {
  const map = new Map();
  let longest = 0;
  for (const line of patterns.split('\n')) {
    if (!line.trim() || line.startsWith('%') || line.startsWith('#')) continue;
    for (const token of line.trim().split(/\s+/)) {
      let letters = '';
      const values = [0];
      for (const c of token) if (c >= '0' && c <= '9') values[values.length - 1] = Number(c); else { letters += c; values.push(0); }
      map.set(letters, values);
      longest = Math.max(longest, letters.length);
    }
  }
  const cache = new Map();
  const word = (value) => {
    if (cache.has(value)) return cache.get(value);
    let result = value;
    if (value.length >= 5 && map.size) {
      const padded = '.' + value.toLowerCase() + '.', points = new Array(padded.length + 1).fill(0);
      for (let s = 0; s < padded.length; s++) for (let n = 1; n <= longest && s + n <= padded.length; n++) {
        const values = map.get(padded.slice(s, s + n));
        if (values) for (let j = 0; j < values.length; j++) if (values[j] > points[s + j]) points[s + j] = values[j];
      }
      result = '';
      for (let i = 0; i < value.length; i++) result += (i >= 2 && i <= value.length - 2 && points[i + 1] % 2 ? SOFT : '') + value[i];
    }
    cache.set(value, result);
    return result;
  };
  // Addresses stay whole, as the engine keeps them.
  return (text) => text.replace(/\S+/g, (token) => (/[@/]|\w\.\w/.test(token) || token.includes(SOFT) ? token : token.replace(/[A-Za-z]+/g, word)));
}
