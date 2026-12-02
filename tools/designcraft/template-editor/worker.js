import { buildPage, compilePage } from '../../../public/designcraft/compiler/page-compiler.js';
import { base64ToBytes, loadHeadless, wasmExecutor } from '../../../public/designcraft/compiler/executors.js';
import { sha256Hex } from '../../../public/designcraft/compiler/native-doc.js';

let runtime;

async function initialize({ engine, fonts }) {
  const { manifest, glue, archive } = engine;
  const packed = base64ToBytes(archive);
  if (await sha256Hex(packed) !== manifest.wasm.compressedSha256) {
    throw new Error('The embedded DesignCraft archive failed its integrity check.');
  }
  const stream = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  const wasm = new Uint8Array(await new Response(stream).arrayBuffer());
  if (await sha256Hex(wasm) !== manifest.wasm.sha256) {
    throw new Error('The embedded DesignCraft engine failed its integrity check.');
  }
  const glueUrl = URL.createObjectURL(new Blob([glue], { type: 'text/javascript' }));
  try {
    return {
      executor: wasmExecutor(await loadHeadless(glueUrl, wasm)),
      fonts: fonts.map(({ name, data }) => ({ name, bytes: base64ToBytes(data) })),
    };
  } finally {
    URL.revokeObjectURL(glueUrl);
  }
}

self.addEventListener('message', async ({ data }) => {
  try {
    if (data.runtime) runtime = initialize(data.runtime);
    const { executor, fonts } = await runtime;
    const { library, issue, media } = data.project;
    const page = issue.layoutPlan.pages[0];
    const built = await buildPage({
      library, issue, templateId: page.templateId, articleIds: page.articleIds,
      pageNumber: page.pageNumber, pageId: page.id,
      markdownit: self.markdownit,
      loadMedia: async ({ path }) => Object.hasOwn(media, path) ? base64ToBytes(media[path]) : null,
    });
    const { artifacts } = await compilePage(built, { executor, fonts, JSZip: self.JSZip });
    const preview = await executor.renderPng(artifacts.native, { scale: 1.4 });
    self.postMessage({
      preview, native: artifacts.native, pdf: artifacts.pdf, idml: artifacts.idml,
      preflight: artifacts.preflight,
    });
  } catch (error) {
    const problems = error.artifacts?.preflight?.issues.filter((issue) => issue.severity === 'error');
    self.postMessage({ error: problems?.map((issue) => issue.message).join(' ') || error.message });
  }
});
