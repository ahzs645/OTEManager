'use strict';

async function setupSectionTemplates() {
  await plannerReady;
  if (!library) return;
  const panel = editorNode('details', { id: 'section-templates' });
  panel.append(editorNode('summary', {}, 'Reusable sections'));
  $('piece-type').closest('details').before(panel);
  const picker = editorNode('select');
  editorLabel(panel, 'Section template', picker);
  const add = editorNode('button', { type: 'button', className: 'outline' }, 'Add section to page');
  const status = editorNode('p', { className: 'muted', role: 'status' });
  panel.append(add, status);

  const manager = editorNode('details');
  manager.append(editorNode('summary', {}, 'Define a section template'));
  const editPicker = editorNode('select');
  editorLabel(manager, 'Template to edit', editPicker);
  const name = editorNode('input', { type: 'text', required: true, maxLength: 80 });
  editorLabel(manager, 'Section name', name);
  const fieldList = editorNode('div');
  const addField = editorNode('button', { type: 'button', className: 'outline' }, 'Add input');
  const save = editorNode('button', { type: 'button', className: 'outline' }, 'Save template');
  const reload = editorNode('button', { type: 'button', className: 'outline' }, 'Reload templates');
  manager.append(fieldList, addField, save, reload);
  panel.append(manager);
  let president;
  let templates = [];
  let fields = [];
  let busy = false;

  const refreshPickers = (id = picker.value, editing = editPicker.value) => {
    const option = (value, label) => editorNode('option', { value }, label);
    picker.replaceChildren(option('', 'Choose a section template'));
    if (president) picker.append(option(president.id, president.name + ' · InDesign'));
    editPicker.replaceChildren(option('', 'New section template'));
    for (const template of templates) {
      picker.append(option(template.id, template.name));
      editPicker.append(option(template.id, template.name));
    }
    picker.value = id || '';
    editPicker.value = editing || '';
  };

  function renderFields() {
    fieldList.replaceChildren();
    fields.forEach((field, index) => {
      const group = editorNode('fieldset');
      group.append(editorNode('legend', {}, 'Input ' + (index + 1)));
      const label = editorNode('input', { type: 'text', required: true, maxLength: 80, value: field.label });
      const multiline = editorNode('input', { type: 'checkbox', checked: field.multiline });
      const required = editorNode('input', { type: 'checkbox', checked: field.required });
      label.oninput = () => { field.label = label.value; };
      multiline.onchange = () => { field.multiline = multiline.checked; };
      required.onchange = () => { field.required = required.checked; };
      editorLabel(group, 'Input label', label);
      editorLabel(group, 'Multiple lines', multiline);
      editorLabel(group, 'Required for composition', required);
      const remove = editorNode('button', { type: 'button', disabled: fields.length === 1 }, 'Remove input');
      remove.onclick = () => { fields.splice(index, 1); renderFields(); };
      group.append(remove);
      fieldList.append(group);
    });
    addField.disabled = fields.length >= 12;
  }

  function editTemplate() {
    const existing = templates.find(template => template.id === editPicker.value);
    name.value = existing?.name || '';
    fields = existing ? copy(existing.fields) : [{ label: '', multiline: true, required: false }];
    renderFields();
  }

  async function loadTemplates() {
    try {
      const response = await fetch('/api/issue-section-templates', { cache: 'no-store' });
      if (!response.ok) throw Error('Could not load the shared section library.');
      const data = await response.json();
      templates = data.templates.sort((a, b) => a.name.localeCompare(b.name));
      refreshPickers();
      editTemplate();
      status.textContent = '';
    } catch (error) {
      status.textContent = error.message;
    }
  }

  editPicker.onchange = editTemplate;
  addField.onclick = () => {
    fields.push({ label: '', multiline: true, required: false });
    renderFields();
    fieldList.lastElementChild.querySelector('input').focus();
  };
  reload.onclick = loadTemplates;
  save.onclick = async () => {
    if (busy) return;
    const existing = templates.find(template => template.id === editPicker.value);
    const payload = {
      id: existing?.id || crypto.randomUUID(),
      name: name.value.trim(),
      fields: fields.map(field => ({ ...field, label: field.label.trim() })),
      revision: existing?.revision ?? 0,
    };
    if (!payload.name || payload.fields.some(field => !field.label)) {
      status.textContent = 'Enter a section name and a label for every input.';
      return;
    }
    save.disabled = busy = true;
    try {
      const response = await fetch('/api/issue-section-templates', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Could not save the template.');
      templates = [...templates.filter(template => template.id !== payload.id), result.template]
        .sort((a, b) => a.name.localeCompare(b.name));
      refreshPickers(payload.id, payload.id);
      editTemplate();
      status.textContent = 'Template saved for future placements.';
    } catch (error) {
      status.textContent = error.message;
    } finally {
      save.disabled = busy = false;
    }
  };

  add.onclick = () => {
    try {
      if (selected.kind === 'cover' || selected.source || selected.bodyFlows)
        throw Error('Choose an interior recipe without measured source frames or an existing body flow.');
      const original = picker.value === president?.id ? president : null;
      const custom = templates.find(template => template.id === picker.value);
      if (!original && !custom) throw Error('Choose a section template first.');
      const id = 'section-' + crypto.randomUUID();
      const [left, top, right, bottom] = contentBox(selected);
      const defaultRect = [left, top + (bottom - top) * 0.66, right, bottom];
      const inputs = original?.sectionInputs || [{ key: 'heading', label: 'Heading', required: true },
        ...custom.fields.map((field, index) => ({ ...field, key: 'field_' + (index + 1) }))];
      const values = original?.fields || { heading: custom.name, ...Object.fromEntries(inputs.slice(1).map(field => [field.key, ''])) };
      const block = {
        ...copy(original || { name: custom.name, type: 'section', rect: defaultRect }),
        id, fieldKey: id, sectionInputs: copy(inputs),
      };
      delete block.fields;
      validateBlock(block);
      blocks.push(block);
      sharedFields[id] = copy(values);
      renderBlocks();
      renderPage();
      $('piece-type').closest('details').open = true;
      status.textContent = 'Section added. Fill in its inputs under Custom page pieces, then save the page.';
    } catch (error) {
      status.textContent = error.message;
    }
  };

  refreshPickers();
  editTemplate();
  try {
    const response = await fetch('section-templates.json');
    if (response.ok) ({ president } = await response.json());
    refreshPickers();
  } catch {
    status.textContent = 'The InDesign section template could not be loaded.';
  }
  if (new URLSearchParams(location.search).get('workspace') === '1') await loadTemplates();
}

setupSectionTemplates();
