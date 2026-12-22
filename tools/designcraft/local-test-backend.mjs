#!/usr/bin/env node
// In-memory stand-in for a local Convex deployment, for trying the interface where the Convex
// backend binary cannot be downloaded (CI, sandboxes). It runs this repository's real Convex
// functions through convex-test and answers the HTTP calls the app server makes. Data is lost
// when it stops, and it only listens on this computer.
//
//   node tools/designcraft/local-test-backend.mjs --port 3999 [--seed tests/fixtures/designcraft-march-2025]
//   CONVEX_URL=http://127.0.0.1:3999 CONVEX_SERVER_SECRET=local-test npm run dev
import { createServer as createHttpServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { createServer as createVite } from 'vite';
import { convexToJson, jsonToConvex } from 'convex/values';
import { makeFunctionReference } from 'convex/server';

const option = (name, fallback) => { const at = process.argv.indexOf('--' + name); return at > 0 ? process.argv[at + 1] : fallback; };
const port = Number(option('port', 3999)), secret = process.env.CONVEX_SERVER_SECRET ||= 'local-test';
const root = resolve(import.meta.dirname, '../..'), origin = `http://127.0.0.1:${port}`;

const vite = await createVite({ root, configFile: false, appType: 'custom', logLevel: 'error', server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true } });
const backend = await vite.ssrLoadModule('/tools/designcraft/local-test-modules.ts');
const t = backend.open(), codec = backend.codec, blobs = new Map(), addresses = new Map();
async function remember(storageId, blob) {
  blobs.set(storageId, blob);
  const address = await serial(() => t.run((ctx) => ctx.storage.getUrl(storageId)));
  addresses.set(decodeURIComponent(new URL(address).pathname.slice('/api/storage/'.length)), storageId);
}
const local = (value) => JSON.parse(JSON.stringify(value).replaceAll('https://some-deployment.convex.cloud', origin));
// convex-test runs one transaction at a time.
let queue = Promise.resolve();
const serial = (work) => { const next = queue.then(work, work); queue = next.catch(() => {}); return next; };
const call = (kind, path, args) => serial(() => t[kind](makeFunctionReference(path), args));

async function store(path, bytes, mimeType) {
  const storageId = await serial(() => t.run((ctx) => ctx.storage.store(new Blob([bytes], { type: mimeType }))));
  await remember(storageId, { bytes, mimeType });
  await call('mutation', 'files:finalize', { secret, path, storageId, size: bytes.length, mimeType, sha256: createHash('sha256').update(bytes).digest('hex') });
}
const write = async (operation, data) => codec.fromWire(await call('mutation', 'app:write', { secret, operation, data: codec.toWire(data) }));

/** An issue folder with issue.json and media/, as in tests/fixtures. Returns the new issue's id. */
async function seed(folder) {
  const bundle = JSON.parse(await readFile(join(folder, 'issue.json'), 'utf8')), info = bundle.issue;
  const { volume } = await write('createVolume', { volumeNumber: info.volume, year: info.year });
  const { issue } = await write('createIssue', { volumeId: volume.id, issueNumber: info.number, title: info.title, releaseDate: info.date ? new Date(info.date + 'T12:00:00Z') : undefined });
  for (const source of bundle.articles) {
    const [givenName, ...surname] = String(source.author || 'Staff Writer').split(' ');
    const { articleId } = await write('createArticle', { title: source.title, authorGivenName: givenName, authorSurname: surname.join(' ') || 'Writer', authorEmail: `${source.id}@example.test`, issueId: issue.id });
    await write('updateArticleContent', { articleId, content: source.body });
    for (const [index, photo] of source.photos.entries()) {
      const bytes = await readFile(join(folder, photo.path)), name = basename(photo.path), path = `articles/${articleId}/${name}`;
      await store(path, bytes, /\.png$/i.test(name) ? 'image/png' : 'image/jpeg');
      await write('addAttachment', { articleId, attachmentType: 'photo', originalFileName: name, fileName: name, filePath: path, fileSize: bytes.length, mimeType: /\.png$/i.test(name) ? 'image/png' : 'image/jpeg', caption: photo.caption, photoNumber: index + 1 });
    }
  }
  return issue.id;
}

const body = async (request) => { const parts = []; for await (const part of request) parts.push(part); return Buffer.concat(parts); };
createHttpServer(async (request, response) => {
  const send = (status, value) => { response.writeHead(status, { 'content-type': 'application/json' }); response.end(JSON.stringify(value)); };
  try {
    const url = new URL(request.url, origin);
    if (request.method === 'GET' && url.pathname.startsWith('/api/storage/')) {
      // The test runtime makes its own file addresses, so match by them: an ID may hold any base64 character.
      const key = decodeURIComponent(url.pathname.slice('/api/storage/'.length)), blob = blobs.get(key) ?? blobs.get(addresses.get(key));
      if (!blob) return send(404, { error: 'not found' });
      response.writeHead(200, { 'content-type': blob.mimeType, 'content-length': blob.bytes.length });
      return response.end(blob.bytes);
    }
    if (request.method !== 'POST') return send(404, { error: 'not found' });
    const bytes = await body(request);
    if (url.pathname === '/api/storage/upload') {
      const mimeType = request.headers['content-type'] || 'application/octet-stream';
      const storageId = await serial(() => t.run((ctx) => ctx.storage.store(new Blob([bytes], { type: mimeType }))));
      await remember(storageId, { bytes, mimeType });
      return send(200, { storageId });
    }
    const kind = { '/api/query': 'query', '/api/mutation': 'mutation' }[url.pathname];
    if (!kind) return send(404, { error: 'not found' });
    const { path, args } = JSON.parse(bytes.toString('utf8'));
    try { return send(200, { status: 'success', value: local(convexToJson((await call(kind, path, jsonToConvex(args[0]))) ?? null)), logLines: [] }); }
    catch (error) { return send(560, { status: 'error', errorMessage: error instanceof Error ? error.message : String(error), logLines: [] }); }
  } catch (error) { send(500, { error: String(error) }); }
}).listen(port, '127.0.0.1', async () => {
  const folders = process.argv.flatMap((value, index, all) => (value === '--seed' ? [all[index + 1]] : []));
  for (const folder of folders) console.log(`seeded ${folder}: issue ${await seed(resolve(folder))}`);
  console.log(`local test backend ready on ${origin}`);
});
