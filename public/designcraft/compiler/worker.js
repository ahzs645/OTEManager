// Client-only DesignCraft composition. Runs in a Web Worker so the page stays
// responsive; takes the same recipe ZIP the planner sends to the server.
// Nothing leaves this browser: articles, photos and any private fonts the
// user supplies stay on this device.
'use strict';
importScripts('../assets/jszip.min.js', '../assets/markdown-it.min.js');

const BRAND = new Set(['assets/ote-horizontal-logo.png', 'assets/ote-stacked-logo.pdf', 'assets/ote-stacked-logo.png', 'assets/source-cover-photo.jpeg']);
const FONT_FILES = ['Salted-Regular.ttf', 'LICENSE-Salted.txt', 'SourceSans3-Regular.ttf', 'SourceSans3-Semibold.ttf', 'SourceSans3-Bold.ttf', 'SourceSans3-It.ttf',
  'SourceSerif4-Regular.ttf', 'SourceSerif4-It.ttf', 'SourceSerif4-Bold.ttf', 'SourceSerif4-BoldIt.ttf', 'JetBrainsMono-Regular.ttf',
  'OFL-SourceSans3.txt', 'OFL-SourceSerif4.txt', 'OFL-JetBrainsMono.txt'];
// Additional design faces, fetched the first time a house template is used.
const DESIGN_FONT_FILES = ['Barlow-Black.ttf', 'Barlow-ExtraBold.ttf', 'Barlow-SemiBold.ttf', 'CaveatBrush-Regular.ttf',
  'texgyreheros-regular.otf', 'texgyreheros-bold.otf', 'texgyreheros-italic.otf', 'texgyreheros-bolditalic.otf', 'texgyreheroscn-bold.otf',
  'OFL-Barlow.txt', 'OFL-CaveatBrush.txt', 'GUST-FONT-LICENSE-TeXGyreHeros.txt'];
const DESIGN_ART = /^original-art\/[a-z0-9][a-z0-9.-]{0,120}\.designcraft$/;
const SOURCE_ART = /^source-art\/[a-z0-9][a-z0-9-]{0,120}\.(?:pdf|png|jpe?g|tiff?|webp)$/;
const SOURCE_PDF = /^originals\/[a-z0-9][a-z0-9-]{0,120}\.pdf$/;
let modules, executor, portableFonts, designFonts, version;

async function fetchBytes(path) {
  const response = await fetch(new URL(path, self.location));
  if (!response.ok) throw new Error(`Unavailable: ${path} (${response.status})`);
  return new Uint8Array(await response.arrayBuffer());
}

async function loadDesignFonts() {
  const manifest = JSON.parse(new TextDecoder().decode(await fetchBytes('../assets/fonts/house-fonts.json')));
  const files = [...new Set([...DESIGN_FONT_FILES, ...manifest.files.filter(name => !FONT_FILES.includes(name))])];
  return Promise.all(files.map(async name => ({ name, bytes: await fetchBytes('../assets/fonts/' + name) })));
}

async function init() {
  if (executor) return;
  const [pages, issues, variants, executors, reflow] = await Promise.all(['./page-compiler.js', './issue-compiler.js', './variants.js', './executors.js', './issue-reflow.js'].map((m) => import(m)));
  const { Engine, manifest } = await executors.loadHeadlessEngine(new URL('../headless/', self.location).href);
  modules = { pages, issues, variants, reflow };
  executor = executors.wasmExecutor(Engine);
  version = executor.version;
  portableFonts = await Promise.all(FONT_FILES.map(async (name) => ({ name, bytes: await fetchBytes('../assets/fonts/' + name) })));
  return manifest;
}

async function readRecipe(bytes) {
  const zip = await JSZip.loadAsync(bytes);
  const json = async (name) => { const entry = zip.file(name); return entry ? JSON.parse(await entry.async('string')) : null; };
  const issue = await json('issue.json'), library = await json('templates.json');
  if (!issue || !library) throw new Error('The recipe needs issue.json and templates.json.');
  const loadMedia = async ({ path }) => {
    if (typeof path !== 'string' || path.startsWith('/') || path.split('/').includes('..')) return null;
    const entry = zip.file(path);
    if (entry) return entry.async('uint8array');
    return BRAND.has(path) || DESIGN_ART.test(path) || SOURCE_ART.test(path) || SOURCE_PDF.test(path) ? fetchBytes('../' + path) : null;
  };
  return { zip, issue, library, plan: await json('page-plan.json'), loadMedia };
}

const encode = (value) => new TextEncoder().encode(JSON.stringify(value, null, 2) + '\n');

async function bundle(prefix, artifacts, fonts, recipeZip) {
  const out = new JSZip();
  const files = {
    [prefix + '.designcraft']: artifacts.native, [prefix + '.pdf']: artifacts.pdf, [prefix + '.idml']: artifacts.idml,
    'build-manifest.json': artifacts.manifest && encode(artifacts.manifest), 'preflight.json': artifacts.preflight && encode(artifacts.preflight),
    [prefix === 'issue' ? 'source-issue.json' : 'source-record.json']: (artifacts.sourceIssue || artifacts.sourceRecord) && encode(artifacts.sourceIssue || artifacts.sourceRecord),
    'interchange-metadata.json': artifacts.interchange && encode(artifacts.interchange),
  };
  if (artifacts.draftName && artifacts.native) { delete files[prefix + '.designcraft']; files[artifacts.draftName] = artifacts.native; }
  for (const [name, data] of Object.entries(files)) if (data) out.file(name, data);
  for (const font of fonts) out.file('Document Fonts/' + font.name, font.bytes);
  for (const [name, entry] of Object.entries(recipeZip.files)) if (!entry.dir) out.file('recipe/' + name, await entry.async('uint8array'));
  out.file('README.txt', 'OTE native output, composed in the browser by the headless DesignCraft engine. Keep Document Fonts and interchange-metadata.json beside the document. Failed builds retain a complete source and any native draft; PDF/IDML final exports exist only after compiler preflight passes. Review the DesignCraft proof against the printer’s requirements.\n');
  return out.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

async function fontsFor(message, library) {
  const extra = (message.fonts || []).map((f) => ({ name: f.name, bytes: new Uint8Array(f.bytes) }));
  const fonts = message.fontProfile === 'original2025' ? [...extra] : [...portableFonts];
  if (message.fontProfile === 'original2025') {
    // A captured source style may name any bundled open family as its scoped
    // substitute. Keep that full fallback scope; uploaded filenames win.
    const present = new Set(fonts.map((f) => f.name));
    fonts.push(...portableFonts.filter((f) => !present.has(f.name)));
  }
  if (modules.pages.usesDesigns(library)) {
    designFonts ??= await loadDesignFonts();
    const present = new Set(fonts.map((f) => f.name));
    fonts.push(...designFonts.filter((f) => !present.has(f.name)));
  }
  return fonts;
}

/** The templates a recipe's plan uses (a page recipe: its selected template). */
function plannedLibrary(recipe, templateId) {
  const ids = new Set(templateId ? [templateId] : (recipe.issue.layoutPlan?.pages ?? []).map((p) => p.templateId));
  return { ...recipe.library, templates: recipe.library.templates.filter((t) => ids.has(t.id)) };
}

/** Faces the supplied original fonts lack, so a design uses its open substitutes for them. */
const substitutesFor = (message, library, fonts) => message.fontProfile === 'original2025' ? modules.pages.designFontGaps(library, fonts) : [];

async function orientJpeg(bytes) {
  const image = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }), { imageOrientation: 'from-image' });
  try {
    const canvas = new OffscreenCanvas(image.width, image.height);
    canvas.getContext('2d').drawImage(image, 0, 0);
    const output = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
    return new Uint8Array(await output.arrayBuffer());
  } finally {
    image.close();
  }
}

const handlers = {
  async init() { const manifest = await init(); return { version, upstream: manifest?.upstream }; },

  async compile(message) {
    await init();
    const recipe = await readRecipe(message.recipe);
    const templateId = message.mode === 'issue' ? null : recipe.plan?.templateId || (recipe.library.templates.length === 1 ? recipe.library.templates[0].id : null);
    const planned = plannedLibrary(recipe, templateId);
    const fonts = await fontsFor(message, planned), fontProfile = message.fontProfile || 'portable';
    const progress = (detail) => self.postMessage({ id: message.id, progress: detail });
    const common = { markdownit: self.markdownit, JSZip: self.JSZip, executor, loadMedia: recipe.loadMedia, fontProfile, substituteFonts: substitutesFor(message, planned, fonts), orientJpeg };
    const coverProof = message.mode === 'cover-proof';
    const prefix = message.mode === 'issue' ? 'issue' : coverProof ? 'cover-proof' : 'page';
    const docFonts = modules.pages.documentFonts(fonts, fontProfile, modules.pages.usesDesigns(planned));
    // The editor has its own font database. Carry every face used by this
    // document, including bundled open substitutes for original house designs.
    const localFonts = docFonts.filter((font) => /\.(ttf|otf|ttc|otc)$/i.test(font.name)).map((font) => ({
      name: font.name, bytes: font.bytes.buffer.slice(font.bytes.byteOffset, font.bytes.byteOffset + font.bytes.byteLength),
    }));
    try {
      let result;
      if (message.mode === 'issue') {
        result = await modules.issues.compileIssue({ ...common, library: recipe.library, issue: recipe.issue, booklet: !!message.booklet, allowUnplaced: !!message.allowUnplaced, fonts, onProgress: progress,
          fitCoverTitles: recipe.issue.layoutPlan?.cover?.fitTitles !== false });
      } else {
        const compileOptions = { executor, fonts, JSZip: self.JSZip };
        const build = template => modules.pages.buildPage({
          ...common, library: recipe.library, templateId, template, issue: recipe.issue,
          articleIds: recipe.plan?.articleIds?.length ? recipe.plan.articleIds : null,
          pageNumber: Number(recipe.plan?.controls?.['page-number'] || 1), pageId: 'page-1', coverProof,
        });
        let template = planned.templates[0];
        if (coverProof && template?.design && recipe.issue.layoutPlan?.cover?.fitTitles !== false) {
          const fit = await modules.issues.fitCoverForOutput(template, build, compileOptions);
          if (fit) template = fit.template;
        }
        result = await modules.pages.compilePage(await build(template), compileOptions);
      }
      const zip = await bundle(prefix, result.artifacts, docFonts, recipe.zip);
      return { status: 'completed', prefix, version, manifest: result.manifest, preflight: result.artifacts.preflight, native: result.artifacts.native, pdf: result.artifacts.pdf, idml: result.artifacts.idml, bundle: zip, localFonts };
    } catch (error) {
      if (!error.artifacts) throw error;
      const zip = await bundle(prefix, error.artifacts, docFonts, recipe.zip);
      return { status: 'failed', prefix, version, message: error.message, preflight: error.artifacts.preflight, native: error.artifacts.native, draftName: error.artifacts.draftName, bundle: zip, localFonts };
    }
  },

  async variants(message) {
    await init();
    const recipe = await readRecipe(message.recipe);
    const design = message.design || null, scope = { ...message.library, templates: message.library.templates.filter((t) => (t.design ?? null) === design) };
    const fonts = await fontsFor(message, scope);
    const result = await modules.variants.generatePageVariants({
      library: message.library, issue: recipe.issue, articleIds: message.articleIds, executor, fonts, design, substituteFonts: substitutesFor(message, scope, fonts), tightenHeadlines: !!message.tightenHeadlines, photoFit: !!message.photoFit,
      fontProfile: message.fontProfile || 'portable', loadMedia: recipe.loadMedia, markdownit: self.markdownit, JSZip: self.JSZip, orientJpeg,
      limit: message.limit || 8, keep: message.keep || 4, previewScale: 0.32,
      onProgress: (detail) => self.postMessage({ id: message.id, progress: detail }),
    });
    return {
      considered: result.considered, composed: result.composed,
      variants: result.variants.map((v) => ({ template: v.template, articleIds: v.articleIds, score: v.score, fill: v.fill, crops: v.crops, photos: v.photos, photoFit: v.photoFit, headlineSize: v.headlineSize, headlineFit: v.headlineFit, unusedPhotos: v.unusedPhotos, warnings: v.preflight.warnings, preview: v.preview, pdf: v.pdf, native: v.native })),
      rejected: result.rejected.map((v) => ({ template: v.template.id, name: v.template.name, reason: v.reason })),
    };
  },

  async reflow(message) {
    await init();
    const recipe = await readRecipe(message.recipe);
    if (recipe.issue.sourceIssue || recipe.issue.sourceIssueReference) throw new Error('Source reconstructions keep their original pagination.');
    const saved = new Map(recipe.plan.savedPages.map((page) => [page.id, page]));
    const library = plannedLibrary(recipe, null), fonts = await fontsFor(message, library);
    const result = await modules.reflow.reflowIssue({
      library, issue: recipe.issue, executor, fonts, fontProfile: message.fontProfile || 'portable',
      substituteFonts: substitutesFor(message, library, fonts), orientJpeg, loadMedia: recipe.loadMedia,
      markdownit: self.markdownit, JSZip: self.JSZip, protectedPageIds: message.protectedPageIds,
      fitPhotos: message.fitPhotos, pageBlocks: Object.fromEntries([...saved].map(([id, page]) => [id, page.blocks])),
      onProgress: (detail) => self.postMessage({ id: message.id, progress: detail }),
    });
    const previous = new Map(library.templates.map((template) => [template.id, template]));
    const next = new Map(result.library.templates.map((template) => [template.id, template]));
    const pages = result.issue.layoutPlan.pages.map((page) => {
      const current = saved.get(page.id), updated = next.get(page.templateId);
      if (updated === previous.get(page.templateId)) return current;
      const template = { ...updated, id: current.template.id };
      return { ...current, template, baseTemplate: template, articleIds: page.articleIds };
    });
    return { pages, articleFlows: result.issue.layoutPlan.articleFlows, changes: result.changes };
  },

  async suggestIssue(message) {
    await init();
    const recipe = await readRecipe(message.recipe);
    const design = message.design || null, scope = { ...message.library, templates: message.library.templates.filter((t) => (t.design ?? null) === design) };
    const fonts = await fontsFor(message, scope);
    const plan = await modules.variants.suggestIssuePlan({
      library: message.library, issue: recipe.issue, articleIds: message.articleIds, executor, fonts, design,
      pageBudget: message.pageBudget, existingPages: message.existingPages, protectedPageIds: message.protectedPageIds,
      pageLibraries: message.pageLibraries, reservations: message.reservations,
      articleFlows: message.articleFlows, articleConstraints: message.articleConstraints,
      fontProfile: message.fontProfile || 'portable', substituteFonts: substitutesFor(message, scope, fonts), tightenHeadlines: !!message.tightenHeadlines, photoFit: !!message.photoFit,
      loadMedia: recipe.loadMedia, markdownit: self.markdownit, JSZip: self.JSZip, orientJpeg, previewScale: 0,
      onProgress: (detail) => self.postMessage({ id: message.id, progress: detail }),
    });
    return {
      pages: plan.pages.map(({ template, ...page }) => ({ ...page, template })),
      featured: plan.featured, extraTemplates: plan.extraTemplates, articleFlows: plan.articleFlows,
      unplaced: plan.unplaced, pageBudget: plan.pageBudget, confidence: plan.confidence,
      problems: plan.plans.filter((p) => p.error).map((p) => ({ pageNumber: p.pageNumber, articleIds: p.articleIds, error: p.error })),
    };
  },
};

self.onmessage = async ({ data }) => {
  try {
    const result = await handlers[data.type](data);
    const transfer = [];
    const collect = (value) => { if (value instanceof Uint8Array && !transfer.includes(value.buffer)) transfer.push(value.buffer); else if (value && typeof value === 'object') Object.values(value).forEach(collect); };
    collect(result);
    self.postMessage({ id: data.id, result }, transfer);
  } catch (error) {
    self.postMessage({ id: data.id, error: error instanceof Error ? error.message : String(error) });
  }
};
