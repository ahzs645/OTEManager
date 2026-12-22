// Load everything the live page view needs in a browser: Pretext, the open faces, the template
// library and the hyphenation patterns. Loaded once; faces are ready before anything is measured.
import { createHyphenator } from './hyphenate.js';
import { createLiveLayout } from './live-layout.js';
import { LIVE_FACES, liveFontName } from './live-type.js';

let engine = null;
export function loadLiveEngine({ base = '/designcraft/', markdownit }) {
  engine ??= (async () => {
    const at = (path) => new URL(base + path, location.href).href;
    const read = async (path) => { const response = await fetch(at(path)); if (!response.ok) throw new Error(`Unavailable: ${path} (${response.status})`); return response; };
    const files = [...new Set(Object.values(LIVE_FACES).map(([file]) => file))];
    const [pretext, library, patterns] = await Promise.all([
      import(/* @vite-ignore */ at('assets/pretext/rich-inline.js')), read('templates.json').then((r) => r.json()), read('assets/hyphenation/en-us.pat').then((r) => r.text()),
      ...files.map(async (file) => { const face = new FontFace(liveFontName(file), `url("${at('assets/fonts/' + file)}")`); await face.load(); document.fonts.add(face); }),
    ]);
    return { library, live: createLiveLayout({ pretext, markdownit, hyphenate: createHyphenator(patterns), library }) };
  })().catch((error) => { engine = null; throw error; });
  return engine;
}
