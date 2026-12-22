// The sections an editor can add, the layouts they can take and how they can look. All of it is data:
// the layouts use the same small language an editor can write (see sections.js), so any of them can be
// opened as code, changed and kept.

import { DEFAULT_PORTRAIT } from './section-art.js';

const line = (key, label) => ({ key, label }), text = (key, label) => ({ key, label, multiline: true }), photo = (label = 'Photo') => ({ key: 'photo', label, photo: true });
const TOP = [line('heading', 'Heading'), line('kicker', 'Small line above'), text('intro', 'Introduction'), text('closing', 'Closing note')];
const ALL = ['flow', 'beside', 'cards', 'stacked', 'lead-first', 'heading-left', 'numbered', 'ruled', 'centred'];

/** `item`: the parts of one entry. Keys are shared between kinds, so a layout works for any of them. */
export const SECTION_KINDS = [
  {
    key: 'president', label: 'President answers', about: 'Students ask, the president answers', one: 'question', many: 'questions', type: 'printed', look: 'plain', layouts: ['torn-paper', 'press-briefing', 'taped-notes', 'bubbles', 'flow', 'beside', 'stacked', 'cards', 'question-bands', 'lead-first', 'heading-left', 'q-and-a', 'ruled', 'numbered', 'centred'],
    top: [...TOP, line('name', 'Who answers'), line('sign', 'Words on the podium'), photo('Portrait')], item: [text('title', 'Question'), text('body', 'Answer'), line('meta', 'Asked by')],
    sample: { heading: 'President Answers', intro: 'Getting the Answers You Crave: We Ask, the President Delivers!', name: 'The president', sign: 'OTE press briefing', photo: DEFAULT_PORTRAIT, items: [{ title: 'Your question?', body: 'The president’s answer' }] },
  },
  {
    key: 'interview', label: 'Interview', about: 'Questions and answers with one person', one: 'question', many: 'questions', type: 'serif', look: 'plain', layouts: ['q-and-a', 'flow', 'beside', 'heading-left', 'lead-first', 'stacked', 'question-bands', 'ruled', 'bubbles', 'cards', 'numbered', 'centred'],
    top: [...TOP, photo('Portrait')], item: [text('title', 'Question'), text('body', 'Answer')],
    sample: { heading: 'In conversation', intro: 'Who this is and why we spoke with them', items: [{ title: 'Your question?', body: 'The answer' }, { title: 'Another question?', body: 'The answer' }] },
  },
  {
    key: 'events', label: 'Events', about: 'What is on, when and where', one: 'event', many: 'events', type: 'house', look: 'top-rule', layouts: ['agenda', 'cards', 'timeline', 'flow', 'ruled', 'stacked', 'heading-left', 'lead-first', 'centred'],
    top: TOP, item: [line('value', 'Day'), line('title', 'Event'), line('meta', 'Time and place'), text('body', 'Details')],
    sample: { heading: 'On campus', items: [{ value: 'Mon 12', title: 'Event name', meta: 'Time, room', body: 'What happens there' }, { value: 'Thu 15', title: 'Event name', meta: 'Time, room' }, { value: 'Fri 16', title: 'Event name', meta: 'Time, room' }] },
  },
  {
    key: 'people', label: 'People', about: 'Board members, candidates, staff', one: 'person', many: 'people', type: 'house', look: 'plain', layouts: ['portraits', 'portrait-rows', 'cards', 'flow', 'beside', 'ruled', 'stacked', 'heading-left', 'centred'],
    top: TOP, item: [line('title', 'Name'), line('meta', 'Role'), text('body', 'About them'), photo('Portrait')],
    sample: { heading: 'Meet the board', items: [{ title: 'Name', meta: 'Role', body: 'A short introduction' }, { title: 'Name', meta: 'Role', body: 'A short introduction' }, { title: 'Name', meta: 'Role', body: 'A short introduction' }] },
  },
  {
    key: 'facts', label: 'Fact box', about: 'What a reader needs to know', one: 'fact', many: 'facts', type: 'house', look: 'grey', layouts: ['bullets', 'flow', 'beside', 'ruled', 'cards', 'stacked', 'numbered', 'heading-left', 'lead-first', 'centred'],
    top: TOP, item: [line('title', 'Label'), text('body', 'Fact')],
    sample: { heading: 'At a glance', items: [{ title: 'What', body: 'The fact' }, { title: 'When', body: 'The fact' }, { title: 'Who', body: 'The fact' }] },
  },
  {
    key: 'numbers', label: 'By the numbers', about: 'Large figures with a line each', one: 'number', many: 'numbers', type: 'poster', look: 'plain', layouts: ['big-numbers', 'number-rows', 'number-lead', 'cards', 'ruled', 'heading-left'],
    top: TOP, item: [line('value', 'Number'), text('body', 'What it counts')],
    sample: { heading: 'By the numbers', items: [{ value: '00', body: 'What this number counts' }, { value: '00', body: 'What this number counts' }, { value: '00', body: 'What this number counts' }] },
  },
  {
    key: 'timeline', label: 'Timeline', about: 'How something happened, in order', one: 'date', many: 'dates', type: 'house', look: 'plain', layouts: ['timeline', 'timeline-across', 'agenda', 'flow', 'ruled', 'cards', 'heading-left'],
    top: TOP, item: [line('value', 'Date'), line('title', 'What happened'), text('body', 'Details')],
    sample: { heading: 'How we got here', items: [{ value: 'Sept 2', title: 'First event', body: 'What happened' }, { value: 'Oct 9', title: 'Next event', body: 'What happened' }, { value: 'Now', title: 'Where it stands', body: 'What happens next' }] },
  },
  {
    key: 'voices', label: 'What students say', about: 'Short quotes from several people', one: 'voice', many: 'voices', type: 'hand', look: 'plain', layouts: ['quotes', 'quotes-turned', 'bubbles-voices', 'portrait-rows', 'cards', 'flow', 'ruled', 'centred'],
    top: TOP, item: [text('body', 'What they said'), line('title', 'Name'), line('meta', 'Program or year'), photo('Portrait')],
    sample: { heading: 'What do you think?', items: [{ body: '“Their answer”', title: 'Name', meta: 'Program' }, { body: '“Their answer”', title: 'Name', meta: 'Program' }, { body: '“Their answer”', title: 'Name', meta: 'Program' }] },
  },
  {
    key: 'letters', label: 'Letters', about: 'Letters to the editor', one: 'letter', many: 'letters', type: 'serif', look: 'double-rule', layouts: ['letters', 'flow', 'stacked', 'ruled', 'cards', 'heading-left'],
    top: TOP, item: [line('title', 'Subject'), text('body', 'Letter'), line('meta', 'Signed')],
    sample: { heading: 'Letters', items: [{ title: 'Subject', body: 'The letter', meta: 'Name' }] },
  },
  {
    key: 'list', label: 'Top five', about: 'A numbered list', one: 'entry', many: 'entries', type: 'poster', look: 'plain', layouts: ['countdown', 'numbered', 'cards', 'flow', 'ruled', 'lead-first', 'heading-left'],
    top: TOP, item: [line('title', 'Entry'), text('body', 'Why')],
    sample: { heading: 'Top five', items: [1, 2, 3, 4, 5].map((n) => ({ title: `Entry ${n}`, body: 'Why it is here' })) },
  },
  {
    key: 'steps', label: 'How to', about: 'Steps in order', one: 'step', many: 'steps', type: 'house', look: 'outline', layouts: ['numbered', 'steps-across', 'timeline', 'flow', 'ruled', 'cards', 'heading-left'],
    top: TOP, item: [line('title', 'Step'), text('body', 'What to do')],
    sample: { heading: 'How to', items: [{ title: 'First', body: 'What to do' }, { title: 'Then', body: 'What to do' }, { title: 'Last', body: 'What to do' }] },
  },
  {
    key: 'poll', label: 'Poll', about: 'Shares of an answer, drawn as bars', one: 'answer', many: 'answers', type: 'house', look: 'plain', layouts: ['bars', 'bars-beside', 'big-numbers', 'number-rows'],
    top: TOP, item: [line('title', 'Answer'), line('value', 'Percent')],
    sample: { heading: 'We asked', closing: 'How many answered, and when', items: [{ title: 'Yes', value: '0%' }, { title: 'No', value: '0%' }] },
  },
  {
    key: 'contributors', label: 'Contributors', about: 'Who made this issue', one: 'name', many: 'names', type: 'house', look: 'top-rule', layouts: ['credits', 'flow', 'beside', 'cards', 'centred'],
    top: TOP, item: [line('meta', 'Role'), text('body', 'Names')],
    sample: { heading: 'This issue', items: [{ meta: 'Editor', body: 'Name' }, { meta: 'Writers', body: 'Name, name, name' }] },
  },
  {
    key: 'callout', label: 'Call-out', about: 'Contribute, apply, get in touch', one: 'line', many: 'lines', type: 'hand', look: 'reverse', layouts: ['callout', 'callout-row', 'centred', 'beside'],
    top: TOP, item: [line('title', 'Label'), text('body', 'Text')],
    sample: { heading: 'Write for us', intro: 'What you are asking for', closing: 'How to reach you', items: [] },
  },
  {
    key: 'custom', label: 'Your own', about: 'Name the parts and write the layout', one: 'entry', many: 'entries', type: 'house', look: 'plain', layouts: ALL,
    top: TOP, item: [line('title', 'Title'), line('meta', 'Detail'), text('body', 'Text'), photo()],
    sample: { heading: 'Heading', items: [{ title: 'Title', body: 'Text' }, { title: 'Title', body: 'Text' }] },
  },
];
export const kindOf = (key) => SECTION_KINDS.find((k) => k.key === key) ?? SECTION_KINDS.find((k) => k.key === 'custom');

const head = { use: 'head' }, foot = { use: 'foot' }, page = (...middle) => ({ stack: [head, ...middle, foot] });
const T = (value, as, extra) => ({ text: value, as, ...extra });
const entry = [T('{value}', 'meta'), T('{title}', 'lead'), T('{meta}', 'meta'), T('{body}', 'body')];
const signed = [T('{body}', 'quote'), T('{title}', 'lead', { gap: 3 }), T('{meta}', 'small')];

// The three designs the president's question has been printed in, built from the original artwork.
const centred = (value, as, extra) => T(value, as, { align: 'center', ...extra });
const tornHead = (size, intro) => ({ box: { stack: [centred('{kicker}', 'kicker'), centred('{heading}', 'heading', { size }), centred('{intro}', 'intro', { font: 'helvetica', size: intro, leading: 1.2 })], gap: 6 }, art: 'torn-paper', pad: [6, 44, 34, 44] });
const slantAsk = { box: T('{title}', 'lead', { font: 'serif', size: 15, leading: 1.33 }), shape: 'slant-left', grow: 0.4 }, slantAnswer = { box: T('{body}', 'body', { font: 'serif', size: 15, leading: 1.33 }), shape: 'slant-right' };
const mascot = { art: 'mascot', front: true }, tornExchange = { choose: [
  { from: 270, stack: [{ choose: [{ if: '{first}', row: [{ stack: [mascot, slantAsk], gap: -14 }, { photo: '{photo}', stand: true, width: 168 }], widths: [1.65, 1], gap: 0, align: 'bottom' }, { ...slantAsk, width: 0.8 }] }, { ...slantAnswer, width: 0.72, align: 'right' }], gap: -31 },
  { stack: [{ if: '{first}', row: [mascot, { photo: '{photo}', stand: true, width: 112, align: 'right' }], widths: ['74pt', 1], align: 'bottom' }, slantAsk, { ...slantAnswer, align: 'right', width: 0.94 }], gap: -14 }] };
const handAnswer = { box: T('{body}', 'body', { font: 'helvetica-italic', size: 12.4, leading: 1.4 }), shape: 'hand-left' }, handAsk = { row: [{ box: { lines: [centred('{meta}', 'lead', { font: 'salted', size: 13, ink: 'accent' }), centred('{title}', 'lead', { font: 'helvetica-medium', size: 13 })] }, shape: 'hand-right', turn: -3, grow: 0.6 }, { art: 'hand' }], widths: [1, '47pt'], gap: 4, align: 'bottom' };
const briefing = { stack: [{ photo: '{photo}', stand: true, width: 119, align: 'center' }, { art: 'podium', align: 'center', with: centred('{sign}', 'lead', { font: 'barlow-black', size: 13.5, caps: true, ink: 'paper' }), pad: [0.47, 0.16, 0, 0.16] }], gap: -82 };
const twoToneAt = (extra) => T('{heading}', 'heading', { ...extra, accent: { words: -1, font: 'salted', ink: 'accent' } }), twoTone = { choose: [twoToneAt({ from: 430, size: 35 }), twoToneAt({})] };
const note = (words, fill, turn, extra) => ({ box: words, fill, art: 'creases', turn, grow: 0.35, pad: [9, 10, 12, 12], ...extra });
const askNote = note({ row: [{ stack: [T('Over the Edge is asking...', 'lead', { font: 'salted', size: 12, accent: { words: 3, font: 'barlow-extra', size: 14, ink: 'black' } }), { rule: 0.5, dash: true }, T('{title}', 'lead', { font: 'helvetica-medium', size: 10.5, caps: true })], gap: 4 }, T('?', 'number', { font: 'salted', size: 74 })], widths: [1, '34pt'], gap: 6 }, 'mint', 3.5, { width: 0.8, align: 'right', front: true });
const answerNote = note({ stack: [T('{name} is thinking...', 'lead', { font: 'salted', size: 12, accent: { words: -2, font: 'barlow-extra', size: 15, ink: 'black' } }), { rule: 0.5, dash: true }, T('{body}', 'body', { font: 'helvetica', size: 11 }), { rule: 0.5, dash: true }], gap: 6 }, 'cream', -4.5, { width: 0.86 });
const exchange = { stack: [askNote, answerNote], gap: -14 }, notes = { each: exchange, gap: 4 }, scene = (extra) => ({ photo: '{photo}', scene: true, taped: true, ...extra });

export const SECTION_LAYOUTS = {
  'torn-paper': { label: 'Torn paper, as printed 2024–25', about: 'The original President Answers: squared paper, the mascot and slanted bubbles', code: { box: { stack: [{ choose: [{ from: 480, ...tornHead(30, 14) }, tornHead(20, 12)] }, { box: { stack: [{ each: tornExchange, columns: 'auto', min: 290, max: 2, order: 'down', gap: 20 }, T('{closing}', 'small')], gap: 10 }, pad: [0, 9, 14, 9] }], gap: 4 }, grid: 'lines', pad: 0 } },
  'press-briefing': { label: 'Press briefing, as printed fall 2025', about: 'The podium, a raised hand and hand-drawn bubbles', code: { stack: [T('{kicker}', 'kicker'), twoTone, T('{intro}', 'intro'), { box: { each: { choose: [{ from: 430, if: '{first}', row: [briefing, { stack: [{ ...handAnswer, width: 0.8 }, { ...{ box: handAsk, pad: 0 }, width: 0.86, align: 'right' }], gap: 12 }], widths: ['160pt', 1], gap: 2, align: 'middle' }, { from: 430, unless: '{first}', row: [handAnswer, handAsk], widths: [1.15, 1], gap: 8, align: 'middle' }, { stack: [handAsk, handAnswer, { if: '{first}', ...briefing }], gap: 8 }] }, columns: 'auto', min: 430, gap: 20 }, grid: 'dashes', pad: [14, 12, 14, 12] }, T('{closing}', 'small')], gap: 6 } },
  'taped-notes': { label: 'Taped notes, as printed December 2025', about: 'Two notes on a taped-up photograph. It needs a photo with its background', code: { stack: [T('{kicker}', 'kicker'), twoTone, T('{intro}', 'intro'), { choose: [
    { from: 430, if: '{photo}', unless: '{many}', ...scene({ ratio: 1.95, with: notes, pad: [0.05, 0.04, 0.04, 0.45] }) },
    { from: 430, if: '{photo}', stack: [scene({ ratio: 1.95, with: { each: exchange, take: 'first' }, pad: [0.05, 0.04, 0.04, 0.45] }), { each: exchange, take: 'rest', columns: 'auto', min: 240, max: 3, gap: 8 }], gap: 6 },
    { if: '{photo}', stack: [scene({ ratio: 1.25 }), notes], gap: -34 }, notes] }, T('{closing}', 'small')], gap: 5 } },

  flow: { label: 'Running columns', about: 'One text that runs through as many columns as the width allows', code: page({ flow: entry, columns: 'auto', min: 165 }) },
  beside: { label: 'Label beside text', about: 'Label on the left where there is room, above where there is not', code: page({ each: { choose: [{ from: 270, row: [{ lines: [T('{value}', 'meta'), T('{title}', 'lead'), T('{meta}', 'meta')] }, T('{body}', 'body')], widths: [1, 2], gap: 16 }, { lines: entry }] }, rule: true }) },
  cards: { label: 'Cards', about: 'A grid that adds columns as it widens', code: page({ each: { box: { stack: [{ photo: '{photo}', ratio: 1.3 }, { lines: entry }], gap: 6 }, tint: 0.08, fill: 'accent', pad: 9 }, columns: 'auto', min: 150, equal: true }) },
  stacked: { label: 'Balanced columns', about: 'Whole entries, never split, in columns of even depth', code: page({ each: { lines: entry }, columns: 'auto', min: 165, order: 'down' }) },
  'lead-first': { label: 'First one large', about: 'The first entry across, the rest in columns', code: page({ each: { lines: entry }, columns: 'auto', min: 160, order: 'down', first: { lines: [T('{value}', 'meta'), T('{title}', 'title'), T('{meta}', 'meta'), T('{body}', 'intro')] } }) },
  'heading-left': { label: 'Heading at the left', about: 'Heading and introduction beside the entries', code: { choose: [{ from: 380, row: [{ stack: [head, { photo: '{photo}', ratio: 0.9 }, foot] }, { flow: entry, columns: 'auto', min: 165 }], widths: [1, 2.1], gap: 20 }, page({ flow: entry, columns: 'auto', min: 165 })] } },
  numbered: { label: 'Numbered', about: 'A figure in the margin of every entry', code: page({ each: { row: [T('{n}', 'number'), { lines: entry }], widths: ['26pt', 1], gap: 8 }, columns: 'auto', min: 190, order: 'down' }) },
  ruled: { label: 'Ruled columns', about: 'A line above every entry', code: page({ each: { stack: [{ rule: 0.5 }, { lines: entry }], gap: 5 }, columns: 'auto', min: 150 }) },
  centred: { label: 'Centred', about: 'Everything on the middle axis', code: { stack: [{ use: 'head', align: 'center' }, { each: { lines: entry, align: 'center' } }, { use: 'foot', align: 'center' }] } },

  bubbles: { label: 'Speech bubbles', about: 'As printed in the November issue: question on the left, answer on the right', code: page({ each: { stack: [{ box: { lines: [T('{title}', 'lead'), T('{meta}', 'small')] }, width: 0.7, tail: 'left', radius: 9, stroke: 1, fill: 'paper', pad: 9 }, { box: T('{body}', 'body'), width: 0.86, align: 'right', tail: 'right', radius: 9, fill: 'accent', tint: 0.16, pad: 9 }], gap: 11 }, columns: 'auto', min: 230, order: 'down', gap: 18 }) },
  'q-and-a': { label: 'Q and A letters', about: 'A large Q and A in the margin', code: page({ each: { stack: [{ row: [T('Q', 'number'), T('{title}', 'lead')], widths: ['20pt', 1], gap: 6 }, { row: [T('A', 'number', { ink: 'black' }), T('{body}', 'body')], widths: ['20pt', 1], gap: 6 }], gap: 4 }, columns: 'auto', min: 200, order: 'down', gap: 14 }) },
  'question-bands': { label: 'Questions in bands', about: 'Each question on a solid band, its answer below', code: page({ each: { stack: [{ box: T('{title}', 'lead'), fill: 'accent', ink: 'paper', pad: [6, 8] }, T('{body}', 'body')], gap: 6 }, columns: 'auto', min: 200, order: 'down' }) },
  agenda: { label: 'Day beside event', about: 'The day in a column of its own', code: page({ each: { row: [T('{value}', 'lead', { ink: 'accent' }), { lines: [T('{title}', 'lead'), T('{meta}', 'meta'), T('{body}', 'body')] }], widths: ['58pt', 1], gap: 10 }, rule: true, columns: 'auto', min: 250 }) },
  timeline: { label: 'Line with points', about: 'Down the side', code: page({ each: { box: { lines: entry }, line: 'left', dot: true, pad: [0, 0, 8, 16] }, gap: 0 }) },
  'timeline-across': { label: 'Line across', about: 'Side by side where there is room', code: page({ choose: [{ from: 330, each: { box: { lines: entry }, line: 'top', dot: true, pad: [14, 4, 0, 0] }, columns: 'auto', min: 105, max: 6 }, { each: { box: { lines: entry }, line: 'left', dot: true, pad: [0, 0, 8, 16] }, gap: 0 }] }) },
  portraits: { label: 'Portraits in a grid', about: 'As many across as fit', code: page({ each: { stack: [{ photo: '{photo}', ratio: 0.85 }, { lines: [T('{title}', 'lead'), T('{meta}', 'meta'), T('{body}', 'body')] }], gap: 6 }, columns: 'auto', min: 120, max: 5 }) },
  'portrait-rows': { label: 'Portrait beside text', about: 'A small picture with each entry', code: page({ each: { row: [{ photo: '{photo}', ratio: 1 }, { choose: [{ if: '{title}', lines: [T('{title}', 'lead'), T('{meta}', 'meta'), T('{body}', 'body')] }] }], widths: ['66pt', 1], gap: 10 }, columns: 'auto', min: 240 }) },
  bullets: { label: 'Points', about: 'One line each, labels in bold', code: page({ each: { row: [T('•', 'lead', { ink: 'accent' }), { lines: [T('{title}', 'lead'), T('{body}', 'body')] }], widths: ['8pt', 1], gap: 5 }, columns: 'auto', min: 180, order: 'down', gap: 6 }) },
  'big-numbers': { label: 'Large figures', about: 'A figure over its line', code: page({ each: { stack: [{ rule: 1.5 }, T('{value}', 'value'), { lines: [T('{title}', 'lead'), T('{body}', 'body')] }], gap: 4 }, columns: 'auto', min: 105, max: 6 }) },
  'number-rows': { label: 'Figure beside line', about: 'For narrow columns', code: page({ each: { row: [T('{value}', 'value'), { lines: [T('{title}', 'lead'), T('{body}', 'body')] }], widths: ['76pt', 1], gap: 10, align: 'middle' }, rule: true, columns: 'auto', min: 230 }) },
  'number-lead': { label: 'One huge figure', about: 'The first figure across, the rest below', code: page({ each: { stack: [T('{value}', 'value'), T('{body}', 'body')], gap: 3 }, columns: 'auto', min: 100, first: { stack: [T('{value}', 'huge'), T('{body}', 'intro')], gap: 4 } }) },
  quotes: { label: 'Quotes', about: 'The words large, the name below', code: page({ each: { lines: signed }, columns: 'auto', min: 150 }) },
  'quotes-turned': { label: 'Quotes, left and right', about: 'Alternating sides', code: page({ each: [{ box: { lines: signed }, width: 0.8, pad: 0 }, { box: { lines: signed.map((t) => ({ ...t, align: 'right' })) }, width: 0.8, align: 'right', pad: 0 }], gap: 16 }) },
  'bubbles-voices': { label: 'Bubbles with names', about: 'A speech bubble over each name', code: page({ each: { stack: [{ box: T('{body}', 'body'), tail: 'left', radius: 9, fill: 'accent', tint: 0.14, pad: 9 }, { lines: [T('{title}', 'lead'), T('{meta}', 'small')] }], gap: 13 }, columns: 'auto', min: 150 }) },
  letters: { label: 'Letters', about: 'Signed at the right', code: page({ flow: [T('{title}', 'lead'), T('{body}', 'body'), T('{meta}', 'meta', { align: 'right' })], columns: 'auto', min: 165 }) },
  countdown: { label: 'Large numerals', about: 'A figure as tall as its entry', code: page({ each: { row: [T('{n}', 'value'), { lines: [T('{title}', 'lead'), T('{body}', 'body')] }], widths: ['34pt', 1], gap: 8 }, columns: 'auto', min: 200, rule: true }) },
  'steps-across': { label: 'Steps across', about: 'Side by side where there is room', code: page({ each: { stack: [{ box: T('{n}', 'lead', { align: 'center' }), fill: 'accent', ink: 'paper', radius: 9, width: '24pt', pad: [4, 2] }, { lines: [T('{title}', 'lead'), T('{body}', 'body')] }], gap: 5 }, columns: 'auto', min: 120, max: 5 }) },
  bars: { label: 'Bars', about: 'The answer over its bar', code: page({ each: { stack: [{ row: [T('{title}', 'lead'), T('{value}', 'lead', { align: 'right', ink: 'accent' })], widths: [3, 1], gap: 6 }, { bar: '{value}' }], gap: 3 }, columns: 'auto', min: 240, order: 'down', gap: 10 }) },
  'bars-beside': { label: 'Answer beside bar', about: 'For wide spaces', code: page({ each: { choose: [{ from: 260, row: [T('{title}', 'lead'), { bar: '{value}', height: 13 }, T('{value}', 'lead', { ink: 'accent' })], widths: [2, 5, '40pt'], gap: 8, align: 'middle' }, { stack: [{ row: [T('{title}', 'lead'), T('{value}', 'lead', { align: 'right' })], widths: [3, 1] }, { bar: '{value}' }], gap: 3 }] }, gap: 9 }) },
  credits: { label: 'Credits', about: 'Role over names', code: page({ each: { lines: [T('{meta}', 'meta'), T('{body}', 'body')] }, columns: 'auto', min: 110, max: 6 }) },
  callout: { label: 'Centred call', about: 'One message, large', code: { stack: [T('{kicker}', 'kicker', { align: 'center' }), T('{heading}', 'heading', { align: 'center' }), T('{intro}', 'intro', { align: 'center' }), { each: { lines: [T('{title}', 'lead', { align: 'center' }), T('{body}', 'body', { align: 'center' })] }, columns: 'auto', min: 130 }, T('{closing}', 'lead', { align: 'center' })] } },
  'callout-row': { label: 'Heading beside message', about: 'A strip where there is room', code: { choose: [{ from: 340, row: [{ stack: [T('{kicker}', 'kicker'), T('{heading}', 'heading')] }, { stack: [T('{intro}', 'intro'), { each: { lines: [T('{title}', 'lead'), T('{body}', 'body')] }, columns: 'auto', min: 120 }, T('{closing}', 'lead')] }], widths: [1, 1.3], gap: 18, align: 'middle' }, { stack: [T('{kicker}', 'kicker'), T('{heading}', 'heading'), T('{intro}', 'intro'), { each: { lines: [T('{title}', 'lead'), T('{body}', 'body')] } }, T('{closing}', 'lead')] }] } },
};
/** What surrounds a section and how its heading sits. `wrap` is a box in the layout language. */
export const SECTION_LOOKS = [
  { key: 'plain', label: 'Plain' },
  { key: 'top-rule', label: 'Heavy line above', top: { rule: 3 } },
  { key: 'double-rule', label: 'Lines above and below', top: { rule: 1 }, bottom: { rule: 1 } },
  { key: 'side-bar', label: 'Bar down the side', wrap: { line: 'left', weight: 4, pad: [0, 0, 0, 14] } },
  { key: 'tint', label: 'Tinted', wrap: { fill: 'accent', tint: 0.1, pad: 12 } },
  { key: 'tint-round', label: 'Tinted, round corners', wrap: { fill: 'accent', tint: 0.1, pad: 13, radius: 12 } },
  { key: 'grey', label: 'Grey', wrap: { fill: 'black', tint: 0.07, pad: 12 } },
  { key: 'outline', label: 'Outlined', wrap: { stroke: 1, pad: 12 } },
  { key: 'heavy', label: 'Heavy frame', wrap: { stroke: 3, pad: 13 } },
  { key: 'banner', label: 'Heading on a band', band: true, wrap: { stroke: 1, pad: 12 } },
  { key: 'tab', label: 'Heading on a tab', tab: true, top: { rule: 1.5 } },
  { key: 'reverse', label: 'White on green', wrap: { fill: 'accent', ink: 'paper', pad: 14 } },
  { key: 'reverse-black', label: 'White on black', wrap: { fill: 'black', ink: 'paper', pad: 14 } },
];
export const lookOf = (key) => SECTION_LOOKS.find((l) => l.key === key) ?? SECTION_LOOKS[0];

/** Faces that go together: for the heading, and for questions, names and figures. */
export const SECTION_TYPES = [
  { key: 'printed', label: 'As printed', heading: 'barlow-black', lead: 'helvetica-bold' },
  { key: 'house', label: 'House', heading: 'barlow-black', lead: 'helvetica-bold' },
  { key: 'poster', label: 'Poster', heading: 'barlow-black', lead: 'barlow-extra' },
  { key: 'condensed', label: 'Condensed', heading: 'helvetica-black', lead: 'helvetica-condensed' },
  { key: 'plain', label: 'Helvetica', heading: 'helvetica-bold', lead: 'helvetica-bold' },
  { key: 'serif', label: 'Serif', heading: 'serif-bold', lead: 'serif-bold' },
  { key: 'serif-italic', label: 'Serif italic', heading: 'serif-italic', lead: 'serif-italic' },
  { key: 'hand', label: 'Salted heading', heading: 'salted', lead: 'helvetica-bold' },
  { key: 'hand-all', label: 'Salted throughout', heading: 'salted', lead: 'salted' },
  { key: 'brush', label: 'Caveat Brush heading', heading: 'caveat', lead: 'helvetica-bold' },
  { key: 'brush-all', label: 'Caveat Brush throughout', heading: 'caveat', lead: 'caveat' },
  { key: 'mono', label: 'Typewriter', heading: 'mono', lead: 'mono' },
];
export const typeOf = (key) => SECTION_TYPES.find((t) => t.key === key) ?? SECTION_TYPES[0];
