#!/usr/bin/env node
// Render the house designs' page artwork to transparent WebP for the live page view.
//
//   node tools/designcraft/render-page-art.mjs
//
// Reads the design layers named in templates.json and writes public/designcraft/page-art/. The interior
// header's placeholder "A" is blanked: the page view draws each page's own number at the recorded place.
import JSZip from 'jszip';
import sharp from 'sharp';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '../../public/designcraft'), out = join(root, 'page-art');
const { base64ToBytes, bytesToBase64, loadHeadlessEngine } = await import(pathToFileURL(join(root, 'compiler/executors.js')));
const { readNative, writeNative, textFrames } = await import(pathToFileURL(join(root, 'compiler/native-doc.js')));
const base = pathToFileURL(join(root, 'headless') + '/').href;
const { Engine } = await loadHeadlessEngine(base, async (name) => new Uint8Array(await readFile(new URL(name, base))));
for (const name of await readdir(join(root, 'assets/fonts'))) if (/\.(ttf|otf)$/i.test(name)) Engine.addFont(new Uint8Array(await readFile(join(root, 'assets/fonts', name))));
const library = JSON.parse(await readFile(join(root, 'templates.json'), 'utf8')), manifest = { ppi: 144, art: {} };
await mkdir(out, { recursive: true });
for (const [design, { art }] of Object.entries(library.designs)) for (const [side, layer] of Object.entries(art)) for (const [suffix, file] of [['', layer.portable], ['-over', layer.over?.portable]]) {
  if (!file) continue;
  let bytes = new Uint8Array(await readFile(join(root, file))), number;
  if (side !== 'cover') {
    const { document, entries } = await readNative(bytes, JSZip), headers = textFrames(document).filter((f) => !f.item.label && document.stories[String(f.item.content.story)]?.text === 'A');
    if (headers.length !== 1) throw new Error(`${file}: expected one page number frame`);
    const story = document.stories[String(headers[0].item.content.story)], anchors = headers[0].item.path.subpaths[0].anchors.map((a) => a.p), [, , , , dx, dy] = headers[0].item.transform ?? headers[0].item.xf, xs = anchors.map((p) => p[0]), over = story.chars?.[0]?.over ?? {};
    // Native coordinates run from the spine and the page's middle; the view uses the page's corner.
    number = { x: Math.round(((Math.min(...xs) + Math.max(...xs)) / 2 + dx + (side === 'left' ? 756 : 0)) * 100) / 100, top: Math.round((Math.min(...anchors.map((p) => p[1])) + dy + 396) * 100) / 100, fontFamily: over.fontFamily, fontStyle: over.fontStyle, size: Math.round(over.size * 100) / 100 };
    story.text = ' ';
    bytes = await writeNative(entries, document, JSZip);
  }
  const engine = new Engine();
  engine.execute('file.openBytes', JSON.stringify({ name: 'art.designcraft', base64: bytesToBase64(bytes) }));
  const result = JSON.parse(engine.execute('file.exportPng', JSON.stringify({ pages: '1', ppi: 144, transparent: true })));
  engine.free();
  const image = result.images[0], name = `${design}-${side}${suffix}.webp`;
  await writeFile(join(out, name), await sharp(base64ToBytes(image.base64)).webp({ quality: 88, alphaQuality: 100 }).toBuffer());
  manifest.art[`${design}-${side}${suffix}`] = { file: name, width: image.width, height: image.height, ...(number ? { number } : {}) };
}
await writeFile(join(out, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
