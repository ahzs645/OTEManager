const $ = (id) => document.getElementById(id);
const { projects, fonts, engine, workerSource } = JSON.parse($('editor-data').textContent);
const ZIP = window.JSZip;
const sides = ['compare', 'edit'];
const panels = ['content', 'photos', 'frames'];
const coordinates = ['x', 'y', 'w', 'h'];
let current = projects[0];
let worker;
let nativeFrame, nativeReady = false, nativeOutput, nativeTimer;

function element(tag, attrs = {}) {
  return Object.assign(document.createElement(tag), attrs);
}

function label(text, input) {
  const field = element('label', { textContent: text });
  field.append(input);
  return field;
}

function status(message, kind = '') {
  $('status').textContent = message;
  $('status').dataset.state = kind;
}

function busy(on) {
  for (const id of ['save', 'open', 'template', 'regenerate', 'open-native', 'fields']) $(id).disabled = on;
}

function blobUrl(bytes, type) {
  return URL.createObjectURL(new Blob([bytes], { type }));
}

function download(name, bytes, type) {
  const url = blobUrl(bytes, type);
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function clearDownloads() {
  for (const anchor of $('downloads').querySelectorAll('a')) URL.revokeObjectURL(anchor.href);
  $('downloads').replaceChildren();
  $('downloads').hidden = true;
}

function draftChanged() {
  current.status = 'draft';
  $('proof-label').textContent = 'Last generated page';
  clearDownloads();
  status('Changes are ready to regenerate.');
}

function selectMode(mode) {
  for (const side of sides) $(side).setAttribute('aria-pressed', String(side === mode));
  $('workspace').classList.toggle('editing', mode === 'edit');
  $('editor').hidden = mode !== 'edit';
  $('reference').hidden = mode !== 'compare';
  $('native-workspace').hidden = mode !== 'native';
  $('workspace').hidden = mode === 'native';
  document.body.classList.toggle('native-view', mode === 'native');
}

function sendNativeDocument() {
  const { project, output } = nativeOutput;
  const bytes = output.native.slice().buffer;
  const nativeFonts = fonts.filter(font => /\.(ttf|otf)$/i.test(font.name)).map(({name, data}) => ({
    name, bytes: Uint8Array.from(atob(data), char => char.charCodeAt(0)).buffer,
  }));
  nativeFrame.contentWindow.postMessage({type: 'ote.designcraft.fonts', fonts: nativeFonts},
    location.origin, nativeFonts.map(font => font.bytes));
  nativeFrame.contentWindow.postMessage({type: 'ote.designcraft.open', name: project.id + '.designcraft', bytes},
    location.origin, [bytes]);
}

function openNative(project) {
  const { output } = project;
  if (location.protocol === 'file:') {
    download(project.id + '.designcraft', output.native, 'application/zip');
    status('Editable document downloaded. Open it in DesignCraft.');
    return;
  }
  selectMode('native');
  if (nativeReady && nativeOutput?.output === output) {
    status('DesignCraft editor · use File to save your document edits.');
    return;
  }
  nativeOutput = {project, output};
  status('Opening the editable page in DesignCraft…');
  if (nativeReady) {
    sendNativeDocument();
    return;
  }
  if (nativeFrame) nativeFrame.remove();
  nativeFrame = element('iframe', {title: 'DesignCraft document editor', allow: 'clipboard-read; clipboard-write'});
  nativeFrame.src = 'designcraft/editor/index.html';
  $('native-workspace').append(nativeFrame);
  clearTimeout(nativeTimer);
  nativeTimer = setTimeout(() => {
    status('DesignCraft is taking longer to load. The editable document is available under Downloads.', 'error');
  }, 45000);
}

window.addEventListener('message', event => {
  if (event.origin !== location.origin || event.source !== nativeFrame?.contentWindow) return;
  if (event.data?.type === 'ote.designcraft.ready') {
    nativeReady = true;
    sendNativeDocument();
  } else if (event.data?.type === 'ote.designcraft.received') {
    clearTimeout(nativeTimer);
    status('DesignCraft editor · use File to save your document edits.');
  } else if (event.data?.type === 'ote.designcraft.error') {
    clearTimeout(nativeTimer);
    nativeReady = false;
    status(String(event.data.message || 'DesignCraft could not open the document.'), 'error');
  }
});

function selectPanel(panel) {
  for (const name of panels) {
    $(name + '-tab').setAttribute('aria-pressed', String(name === panel));
    $(name + '-panel').hidden = name !== panel;
  }
}

function imageData(mimeType, base64) {
  return 'data:' + mimeType + ';base64,' + base64;
}

function displayPhoto(photo, index) {
  const details = element('details', { className: 'photo-panel', open: index === 0 });
  const preview = element('img', {
    alt: 'Photo ' + (index + 1),
    src: imageData(photo.mimeType, current.media[photo.path]),
  });
  const replacement = element('input', { type: 'file', accept: 'image/jpeg,image/png' });
  replacement.onchange = async () => {
    const file = replacement.files[0];
    if (!file) return;
    busy(true);
    try {
      const imageType = { 'image/jpeg': '.jpg', 'image/png': '.png' }[file.type];
      if (!imageType) throw new Error('Choose a JPEG or PNG image.');
      const bitmap = await createImageBitmap(file);
      bitmap.close();
      const fileData = await new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(reader.result.split(',', 2)[1]);
        reader.onerror = () => reject(reader.error);
        reader.readAsDataURL(file);
      });
      delete current.media[photo.path];
      photo.path = 'media/photo-' + (index + 1) + imageType;
      photo.mimeType = file.type;
      current.media[photo.path] = fileData;
      preview.src = imageData(photo.mimeType, fileData);
      draftChanged();
    } catch (error) {
      status(error.message || 'The photo could not be read.', 'error');
    } finally {
      replacement.value = '';
      busy(false);
    }
  };
  const caption = element('textarea', { value: photo.caption, rows: 3 });
  caption.oninput = () => { photo.caption = caption.value; draftChanged(); };
  details.append(
    element('summary', { textContent: 'Photo ' + (index + 1) }),
    preview, label('Replace photo ' + (index + 1), replacement), label('Caption ' + (index + 1), caption),
  );
  if (current.library.templates[0].slots.some(
    (slot) => slot.role === 'caption' && slot.photoIndex === index && slot.captionPart === 'credit',
  )) {
    const credit = element('input', { value: photo.credit ?? '', type: 'text' });
    credit.oninput = () => { photo.credit = credit.value; draftChanged(); };
    details.append(label('Credit ' + (index + 1), credit));
  }
  const crop = element('div', { className: 'field-row' });
  for (const [axis, title] of [['x', 'Crop focus X'], ['y', 'Crop focus Y']]) {
    const input = element('input', { type: 'range', min: 0, max: 100, value: String((photo.focus?.[axis] ?? .5) * 100) });
    input.oninput = () => {
      photo.focus = { x: .5, y: .5, ...photo.focus, [axis]: input.valueAsNumber / 100 };
      draftChanged();
    };
    crop.append(label(title, input));
  }
  details.append(crop);
  return details;
}

function activeFrame() {
  return current.library.templates[0].slots.find((item) => item.id === $('frame').value);
}

function displayFrame() {
  const [x, y, right, bottom] = activeFrame().rect;
  const values = [x, y, right - x, bottom - y];
  coordinates.forEach((axis, index) => { $('frame-' + axis).value = Number(values[index].toFixed(2)); });
}

function updateFrame() {
  const [x, y, width, height] = coordinates.map((axis) => $('frame-' + axis).valueAsNumber);
  const { page } = current.library;
  if (![x, y, width, height].every(Number.isFinite) ||
      x < 0 || y < 0 || width <= 0 || height <= 0 || x + width > page.width || y + height > page.height) {
    displayFrame();
    status('Enter frame dimensions that fit inside the page.', 'error');
    return;
  }
  activeFrame().rect = [x, y, x + width, y + height].map((value) => Number(value.toFixed(2)));
  draftChanged();
}

function showProject(project) {
  if (document.body.classList.contains('native-view')) selectMode('compare');
  current = project;
  $('template').value = project.id;
  const article = project.issue.articles[0];
  $('headline').value = article.title;
  $('byline').value = article.author;
  $('body').value = article.body;
  $('date').value = project.issue.issue.date;
  $('folio').value = project.issue.layoutPlan.pages[0].pageNumber;
  $('reference-label').textContent = 'Reference · ' + project.referenceLabel;
  $('reference-image').src = imageData('image/jpeg', project.reference);
  $('reference-image').alt = 'Original print page from ' + project.referenceLabel;
  $('proof-image').src = project.previewUrl ?? imageData('image/jpeg', project.preview);
  $('proof-image').alt = 'DesignCraft page from ' + project.name.toLowerCase() + ' template';
  $('proof-label').textContent = project.status === 'draft' ? 'Last generated page' : 'Regenerated page';
  $('photos-panel').replaceChildren(...article.photos.map(displayPhoto));
  $('frame').replaceChildren(...project.library.templates[0].slots
    .filter((slot) => slot.role !== 'piece')
    .map((slot) => element('option', { value: slot.id, textContent: slot.id.replaceAll('-', ' ') })));
  displayFrame();
  if (project.status === 'draft') {
    clearDownloads();
    status('Recipe loaded. Regenerate to preview its current settings.');
  } else {
    showDownloads();
    if (!project.output) status('Original photos and captions placed from the reference.');
  }
}

function proofFiles(zip, project) {
  const template = project.library.templates[0];
  const planned = project.issue.layoutPlan.pages[0];
  const plan = {
    schemaVersion: 'ote.designcraft.plan.v1', templateId: template.id, articleIds: planned.articleIds,
    baseTemplate: template, controls: { 'page-number': String(planned.pageNumber) },
    savedPages: [{ ...planned, template }], issueBundle: project.issue,
  };
  zip.file('templates.json', JSON.stringify(project.library, null, 2));
  zip.file('issue.json', JSON.stringify(project.issue, null, 2));
  zip.file('page-plan.json', JSON.stringify(plan, null, 2));
  for (const [path, base64] of Object.entries(project.media)) zip.file(path, base64, { base64: true });
}

async function saveRecipe() {
  const zip = new ZIP();
  proofFiles(zip, current);
  download(current.id + '-recipe.zip', await zip.generateAsync({ type: 'uint8array' }), 'application/zip');
}

async function openRecipe(file) {
  busy(true);
  try {
    const zip = await ZIP.loadAsync(file);
    const read = async (path) => JSON.parse(await zip.file(path)?.async('string') ?? 'null');
    const [library, issue] = await Promise.all([read('templates.json'), read('issue.json')]);
    const template = library?.templates?.[0];
    const project = projects.find((candidate) => candidate.id === template?.id);
    const article = issue?.articles?.[0];
    const planned = issue?.layoutPlan?.pages?.[0];
    if (!project || library.templates.length !== 1 || issue.articles.length !== 1 ||
        planned?.templateId !== project.id || planned?.articleIds?.[0] !== article?.id ||
        article.photos?.length !== template.photoCount || !Array.isArray(template.slots) ||
        !['title', 'author', 'body'].every((key) => typeof article[key] === 'string') ||
        !Number.isInteger(planned.pageNumber) || !issue.issue?.date) {
      throw new Error('Open a saved recipe for one of these two templates.');
    }
    const paths = [
      ...article.photos.map((photo) => photo.path),
      ...template.slots.map((slot) => slot.asset).filter(Boolean),
    ];
    const media = {};
    for (const path of new Set(paths)) {
      if (!/^(media|source-art)\/[a-z0-9][a-z0-9.-]*\.(jpg|jpeg|png|pdf)$/i.test(path) || !zip.file(path)) {
        throw new Error('The recipe is missing a local image or masthead asset.');
      }
      media[path] = await zip.file(path).async('base64');
    }
    Object.assign(project, { library, issue, media, output: null, status: 'draft' });
    showProject(project);
    selectMode('edit');
  } catch (error) {
    status(error.message, 'error');
  } finally {
    busy(false);
  }
}

async function exportPackage(project, output) {
  const zip = new ZIP();
  for (const [name, data] of [['page.pdf', output.pdf], ['page.idml', output.idml], ['page.designcraft', output.native]]) {
    zip.file(name, data);
  }
  zip.file('preflight.json', JSON.stringify(output.preflight, null, 2));
  for (const font of fonts) zip.file('Document Fonts/' + font.name, font.data, { base64: true });
  proofFiles(zip.folder('Recipe'), project);
  const bytes = await zip.generateAsync({ type: 'uint8array' });
  download(project.id + '-output.zip', bytes, 'application/zip');
}

function showDownloads() {
  clearDownloads();
  const { output } = current;
  if (!output) return;
  const container = $('downloads');
  const link = (label, content, extension, type) => element('a', {
    textContent: label, href: blobUrl(content, type), download: current.id + '.' + extension,
  });
  const packageButton = element('button', { textContent: 'Package', type: 'button' });
  packageButton.onclick = () => exportPackage(current, output).catch((error) => status(error.message, 'error'));
  container.append(link('PDF', output.pdf, 'pdf', 'application/pdf'),
    link('InDesign IDML', output.idml, 'idml', 'application/zip'),
    link('DesignCraft file', output.native, 'designcraft', 'application/zip'), packageButton);
  container.hidden = false;
  status(output.preflight.warnings
    ? 'Page regenerated with ' + output.preflight.warnings + ' preflight warning(s).'
    : 'Page regenerated · zero preflight errors or warnings.');
}

function regenerate({ editInDesignCraft = false } = {}) {
  if (!$('date').value || !$('folio').validity.valid || !$('folio').value) {
    status('Enter a valid issue date and folio.', 'error');
    return;
  }
  const project = current;
  busy(true);
  clearDownloads();
  status('Running DesignCraft and checking the page…');
  const firstRun = !worker;
  if (firstRun) {
    const workerUrl = blobUrl(workerSource, 'text/javascript');
    worker = new Worker(workerUrl);
    URL.revokeObjectURL(workerUrl);
  }
  worker.onmessage = ({ data }) => {
    if (data.error) {
      status('Page needs adjustment. ' + data.error, 'error');
      busy(false);
      return;
    }
    if (project.previewUrl) URL.revokeObjectURL(project.previewUrl);
    project.previewUrl = blobUrl(data.preview, 'image/png');
    project.output = data;
    project.status = 'generated';
    $('proof-image').src = project.previewUrl;
    $('proof-label').textContent = 'Regenerated page';
    showDownloads();
    busy(false);
    if (editInDesignCraft) openNative(project);
  };
  worker.onerror = (error) => {
    status(error.message || 'The browser could not start DesignCraft.', 'error');
    worker.terminate();
    worker = null;
    busy(false);
  };
  const { library, issue, media } = project;
  worker.postMessage({ project: { library, issue, media }, ...(firstRun ? { runtime: { engine, fonts } } : {}) });
}

for (const side of sides) $(side).onclick = () => selectMode(side);
for (const panel of panels) $(panel + '-tab').onclick = () => selectPanel(panel);
for (const [field, key] of [['headline', 'title'], ['byline', 'author'], ['body', 'body']]) {
  $(field).oninput = () => { current.issue.articles[0][key] = $(field).value; draftChanged(); };
}
$('date').oninput = () => { current.issue.issue.date = $('date').value; draftChanged(); };
$('folio').oninput = () => {
  current.issue.layoutPlan.pages[0].pageNumber = $('folio').valueAsNumber;
  draftChanged();
};
$('frame').onchange = displayFrame;
for (const axis of coordinates) $('frame-' + axis).onchange = updateFrame;
$('template').replaceChildren(...projects.map((project) => element(
  'option', { value: project.id, textContent: project.name + ' · ' + project.referenceLabel },
)));
$('template').onchange = () => showProject(projects.find((project) => project.id === $('template').value));
$('open').onclick = () => $('recipe-file').click();
$('recipe-file').onchange = () => {
  const [file] = $('recipe-file').files;
  $('recipe-file').value = '';
  if (file) openRecipe(file);
};
$('save').onclick = () => saveRecipe().catch((error) => status(error.message, 'error'));
$('regenerate').onclick = () => regenerate();
$('open-native').onclick = () => {
  if (current.status === 'generated' && current.output) openNative(current);
  else regenerate({ editInDesignCraft: true });
};
showProject(current);
