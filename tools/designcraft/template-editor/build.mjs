// Package an offline reference editor using two measured OTE page recipes.
// node tools/designcraft/template-editor/build.mjs RECIPE_WORKSPACE OUTPUT_HTML [--with-editor]
import { cp, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rollup } from 'rollup';

const here = dirname(fileURLToPath(import.meta.url));
const staticDir = resolve(here, '../../../public/designcraft');
const [workspace, output, editorOption] = process.argv.slice(2);
if (!workspace || !output) throw new Error('Specify the recipe workspace and output HTML path.');
const load = (root, name) => readFile(join(root, name), 'utf8');
const asBase64 = async (root, name) => (await readFile(join(root, name))).toString('base64');
const json = async (root, name) => JSON.parse(await load(root, name));
const houseFonts = await json(staticDir, 'assets/fonts/house-fonts.json');
const fontNames = [
  'Barlow-Black.ttf', 'OFL-Barlow.txt',
  'texgyreheroscn-bold.otf', 'GUST-FONT-LICENSE-TeXGyreHeros.txt',
  'SourceSans3-Regular.ttf', 'SourceSans3-Semibold.ttf', 'SourceSans3-Bold.ttf', 'SourceSans3-It.ttf', 'OFL-SourceSans3.txt',
  'SourceSerif4-Regular.ttf', 'SourceSerif4-It.ttf', 'SourceSerif4-Bold.ttf', 'SourceSerif4-BoldIt.ttf', 'OFL-SourceSerif4.txt',
  'JetBrainsMono-Regular.ttf', 'OFL-JetBrainsMono.txt', ...houseFonts.files, ...houseFonts.notices,
];
const fonts = await Promise.all(fontNames.map(async (name) => ({ name, data: await asBase64(staticDir, 'assets/fonts/' + name) })));
const projects = await Promise.all([
  ['photos-below', 'Nov 13, 2025 · Page 7'],
  ['photos-above', 'Dec 4, 2025 · Page 14'],
].map(async ([id, referenceLabel]) => {
  const dir = join(workspace, 'recipes', id);
  const [library, issue, reference, preview] = await Promise.all([
    json(dir, 'templates.json'), json(dir, 'issue.json'),
    asBase64(workspace, id + '-reference.jpg'), asBase64(workspace, id + '-rebuilt.jpg'),
  ]);
  const template = library.templates[0], article = issue.articles[0];
  const paths = [...article.photos.map((photo) => photo.path), ...template.slots.map((slot) => slot.asset).filter(Boolean)];
  const media = Object.fromEntries(await Promise.all(paths.map(async (path) => [path, await asBase64(dir, path)])));
  return { id, name: template.name, referenceLabel, library, issue, reference, preview, media };
}));
const headless = join(staticDir, 'headless');
const manifest = await json(headless, 'manifest.json');
const engine = {
  manifest, glue: await load(headless, manifest.glue.file),
  archive: await asBase64(headless, manifest.wasm.file),
};
const worker = await rollup({ input: join(here, 'worker.js') });
const [{ code: workerCode }] = (await worker.generate({ format: 'iife', inlineDynamicImports: true })).output;
await worker.close();
const [zip, markdown, css, html, editor] = await Promise.all([
  load(staticDir, 'assets/jszip.min.js'), load(staticDir, 'assets/markdown-it.min.js'),
  load(here, 'editor.css'), load(here, 'index.html'), load(here, 'editor.js'),
]);
const zipLicense = await load(staticDir, 'assets/JSZip-LICENSE.txt');
const markdownLicense = await load(staticDir, 'assets/markdown-it-LICENSE.txt');
const workerSource = zip + '\n' + markdown + '\n' + workerCode;
const fontFaces = [
  ['Source Sans 3', 'SourceSans3-Regular.ttf', 400],
  ['Source Sans 3', 'SourceSans3-Semibold.ttf', 600],
  ['Barlow Black', 'Barlow-Black.ttf', 400],
].map(([name, filename, weight]) => {
  const { data } = fonts.find((font) => font.name === filename);
  return '@font-face{font-family:"' + name + '";font-weight:' + weight + ';font-display:swap;src:url(data:font/ttf;base64,' + data + ') format("truetype");}';
}).join('\n');
const data = JSON.stringify({ projects, fonts, engine, workerSource }).replaceAll('<', '\\u003c');
const scripts = (zip + '\n' + editor).replaceAll('</script', '<\\/script');
const bundled = html
  .replace('<style id="editor-css"></style>', () => '<style>' + fontFaces + '\n' + css + '</style>')
  .replace('<script id="editor-data" type="application/json"></script>', () => '<script id="editor-data" type="application/json">' + data + '</script>')
  .replace('<script id="editor-js"></script>', () => '<script>' + scripts + '</script>');
const licenses = [
  ['JSZip', zipLicense],
  ['markdown-it', markdownLicense],
  ['DesignCraft MIT', await load(headless, 'LICENSE-MIT')],
  ['DesignCraft Apache 2.0', await load(headless, 'LICENSE-APACHE')],
].map(([name, license]) => name + '\n' + license).join('\n');
await writeFile(output, bundled.replace('</body>', '<!--\n' + licenses.replaceAll('-->', '--&gt;') + '\n-->\n</body>'));
if (editorOption === '--with-editor') {
  const destination = resolve(dirname(output), 'designcraft');
  const runtime = join(staticDir, 'editor');
  if (staticDir !== destination) {
    await cp(runtime, join(destination, 'editor'), { recursive: true });
    for (const name of ['house-fonts.json', ...houseFonts.files, ...houseFonts.notices]) {
      await cp(join(staticDir, 'assets/fonts', name), join(destination, 'assets/fonts', name));
    }
  }
}
console.log(output);
