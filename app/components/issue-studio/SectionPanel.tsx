import { useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, Plus, X } from "lucide-react";
import { Combobox } from "~/components/Combobox";
import type { LiveFrame, LiveModel, LivePhoto, LiveSavedPage, SavedSection } from "./live-tools";

/* eslint-disable @typescript-eslint/no-explicit-any */
type FieldDef = { key: string; label: string; multiline?: boolean; photo?: boolean };
type Props = {
  model: LiveModel; page: LiveSavedPage; frame: LiveFrame; disabled: boolean; S: any; V: any; I: any; phone: boolean;
  edit: (change: (m: LiveModel) => any, label: string, options?: { settle?: boolean; key?: string; at?: string }) => void; onNotice: (text: string) => void;
  sizeOf: (photo: LivePhoto) => { width: number; height: number } | null;
  library: { saved: SavedSection[]; save: (name: string, section: any, fields: FieldDef[]) => Promise<boolean> };
};
const Area = ({ label, value, rows = 2, onChange, placeholder }: { label: string; value: string; rows?: number; onChange: (value: string) => void; placeholder?: string }) =>
  <label className="live-field">{label}<textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></label>;
const Group = ({ title, name, count, open, children }: { title: string; name: string; count?: number; open?: boolean; children: ReactNode }) =>
  <details className="live-group" data-group={name} open={open || undefined}><summary>{title}{count !== undefined && <span>{count}</span>}</summary>{children}</details>;

/** The words, photos and layout code of a section. The page is set again on every change. */
export function SectionPanel({ model, page, frame, disabled, S, V, I, edit, onNotice, library, phone, sizeOf }: Props) {
  const at = S.sectionAt(page, frame.id), section = at?.section;
  const [paste, setPaste] = useState(""), [story, setStory] = useState(""), [open, setOpen] = useState<number | null>(0);
  const photos = useMemo(() => [...model.articles.values()].flatMap((a) => [...a.photos.map((p) => ({ p, a, spare: false })), ...a.spare.map((p) => ({ p, a, spare: true }))]), [model.articles]);
  if (!section) return null;
  const printed = S.PRINTED_PORTRAITS as Record<string, { label: string }>;
  const kind = S.kindOf(section.kind), { content } = section, items: Record<string, string>[] = content.items ?? [], fields: { top: FieldDef[]; item: FieldDef[] } = S.sectionFields(section);
  const change = (fn: (content: any) => void, label: string, key?: string) => edit((m) => S.setContent(m, page.id, frame.id, fn), label, { key: key ? `${key}${section.id}` : "" });
  const put = (fields: object, label: string, key?: string) => edit((m) => S.setSection(m, page.id, frame.id, fields), label, { key: key ? `${key}${section.id}` : "" });
  const use = (entries: Record<string, string>[], add: boolean) => {
    if (!entries.length) { onNotice("No entries were found in that text."); return; }
    change((c) => { c.items = add && !section.starter ? [...(c.items ?? []), ...entries] : entries; }, add ? "add pasted entries" : "replace the entries");
    setPaste(""); setOpen(null);
    onNotice(`${entries.length} ${entries.length === 1 ? kind.one : kind.many} read. Check them against the original.`);
  };
  const choosePhoto = (value: string, set: (c: any, path: string | undefined) => void) => {
    const found = photos.find((x) => x.p.path === value);
    const size = found && sizeOf(found.p); // a photo that stands by itself keeps its own shape
    edit((m) => { const next = S.setContent(found?.spare ? V.editPlacement(m, found.a.id, { imageChoices: [...I.choicesOf(m, found.a.id), { attachmentId: found.p.id }] }) : m, page.id, frame.id, (c: any) => set(c, value || undefined)); return size ? S.setSection(next, page.id, frame.id, { aspect: { ...section.aspect, [value]: Math.round(size.width / size.height * 1000) / 1000 } }) : next; }, value ? "choose a photo for the section" : "remove a photo from the section");
  };
  const photoField = (def: FieldDef, value: string | undefined, set: (c: any, path: string | undefined) => void) => {
    const current: LivePhoto | undefined = photos.find((x) => x.p.path === value)?.p, focus = section.focus?.[value ?? ""] ?? { x: 0.5, y: 0.35 };
    return <div className="live-section-photo" key={def.key}>
      {current ? <img src={`${current.url}?w=160`} alt="" /> : printed[value ?? ""] && <img src={`/designcraft/${value}`} alt="" />}
      <label className="live-field">{def.label}<Combobox value={value ?? ""} onChange={(v) => choosePhoto(v, set)} placeholder="No photo" options={[{ value: "", label: "No photo" }, ...(kind.key === "president" ? Object.entries(printed).map(([path, p]) => ({ value: path, label: `As printed: ${p.label}` })) : []), ...photos.map(({ p, a, spare }) => ({ value: p.path, label: `${a.title}: ${p.captionText || p.caption || p.name}${spare ? " (not chosen for print yet)" : ""}` }))]} /></label>
      {value && <label className="live-field">Keep the top or the bottom<input type="range" min={0} max={1} step={0.05} value={focus.y} onChange={(e) => put({ focus: { ...section.focus, [value]: { ...focus, y: Number(e.target.value) } } }, "move a photo in its frame", "focus" + value)} /></label>}
    </div>;
  };
  const move = (i: number, by: number) => { change((c) => { const [row] = c.items.splice(i, 1); c.items.splice(i + by, 0, row); }, "move an entry"); setOpen(i + by); };
  const title = (item: Record<string, string>) => [item.value, item.title, item.meta, item.body].find((t) => t?.trim())?.slice(0, 70) || "Empty";
  return (
    <fieldset disabled={disabled} className="live-section">
      <p className="studio-muted">{kind.label}{section.starter ? ". The wording is a sample until you change it." : `, ${items.length} ${items.length === 1 ? kind.one : kind.many}`}</p>
      {frame.problem && <p className="live-code-error" role="alert">{frame.problem}</p>}
      {frame.over != null && !frame.problem && <p className="live-code-error" role="alert">Too long for its space by about {Math.max(1, Math.round((frame.over ?? 0) / 12))} line{Math.round((frame.over ?? 0) / 12) > 1 ? "s" : ""}. Give it more columns, choose a tighter layout, or continue it on another page.</p>}
      <Group title="Heading and introduction" name="section-top" open={!phone}>
        {fields.top.map((def) => def.photo ? photoField(def, content[def.key], (c, path) => { if (path) c[def.key] = path; else delete c[def.key]; })
          : <Area key={def.key} label={def.label} rows={def.multiline ? 2 : 1} value={content[def.key] ?? ""} onChange={(v) => change((c) => { c[def.key] = def.multiline ? v : v.replace(/\n/g, " "); }, `change the ${def.label.toLowerCase()}`, "top" + def.key)} />)}
      </Group>
      <Group title={kind.many[0].toUpperCase() + kind.many.slice(1)} name="section-items" count={items.length} open>
        <ol className="live-entries">{items.map((item, i) => (
          <li key={i} data-open={open === i || undefined}>
            <div><button type="button" className="live-entry-name" aria-expanded={open === i} onClick={() => setOpen(open === i ? null : i)}><b>{i + 1}</b>{title(item)}</button>
              <button type="button" className="btn btn-ghost" aria-label={`Move entry ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={13} /></button>
              <button type="button" className="btn btn-ghost" aria-label={`Move entry ${i + 1} down`} disabled={i === items.length - 1} onClick={() => move(i, 1)}><ArrowDown size={13} /></button>
              <button type="button" className="btn btn-ghost" aria-label={`Remove entry ${i + 1}`} onClick={() => change((c) => { c.items.splice(i, 1); }, "remove an entry")}><X size={13} /></button></div>
            {open === i && fields.item.map((def) => def.photo ? photoField(def, item[def.key], (c, path) => { if (path) c.items[i][def.key] = path; else delete c.items[i][def.key]; })
              : <Area key={def.key} label={def.label} rows={def.key === "body" ? 5 : def.multiline ? 2 : 1} value={item[def.key] ?? ""} onChange={(v) => change((c) => { c.items[i][def.key] = def.multiline ? v : v.replace(/\n/g, " "); }, `change ${kind.one} ${i + 1}`, `item${i}${def.key}`)} />)}
          </li>))}</ol>
        <button type="button" className="btn btn-secondary live-more" onClick={() => { change((c) => { c.items = [...(c.items ?? []), {}]; }, "add an entry"); setOpen(items.length); }}><Plus size={13} /> Add {/^[aeiou]/.test(kind.one) ? "an" : "a"} {kind.one}</button>
      </Group>
      <Group title="Paste or take from a story" name="section-paste">
        <Area label={PASTE_HINT[kind.key] ?? "One entry per line, or a blank line between entries"} rows={6} value={paste} onChange={setPaste} />
        <div className="live-row"><button type="button" className="btn btn-primary" disabled={!paste.trim()} onClick={() => use(S.readEntries(paste, section.kind), false)}>Replace the entries</button><button type="button" className="btn btn-secondary" disabled={!paste.trim()} onClick={() => use(S.readEntries(paste, section.kind), true)}>Add to them</button></div>
        <div className="live-row"><label>From a story<Combobox value={story} onChange={setStory} placeholder="Choose a story…" options={[...model.articles.values()].map((a) => ({ value: a.id, label: a.title }))} /></label>
          <button type="button" className="btn btn-secondary" disabled={!story} onClick={() => use(S.readEntries(model.articles.get(story)?.body ?? "", section.kind), false)}>Use its text</button></div>
      </Group>
      <CodeEditor key={section.id} {...{ section, frame, S, put }} />
      <SaveSection key={"save" + section.id} {...{ section, S, library, onNotice, fields }} />
    </fieldset>
  );
}

const PASTE_HINT: Record<string, string> = {
  president: "Start questions with “Q:” and answers with “A:”, or end questions with a question mark",
  interview: "Start questions with “Q:” and answers with “A:”, or end questions with a question mark",
  events: "One event per line: “Mon 12: Open mic”, or a blank line between longer ones",
  poll: "One answer per line with its figure: “Yes 61%”", numbers: "One figure per line: “4,812 students voted”",
  timeline: "One date per line: “September: Classes begin”", voices: "The words, then the name on the next line. A blank line between people",
};
const SNIPPETS: [string, string, string][] = [
  ["Text", "Words, with an entry’s parts in braces. “as” sets the kind of text.", '{ "text": "{title}", "as": "lead" }'],
  ["Side by side", "“widths” are shares, or points such as \"70pt\".", '{ "row": [ { "text": "{title}", "as": "lead" }, { "text": "{body}" } ], "widths": [1, 2] }'],
  ["Once per entry", "“auto” adds a column for every “min” points of width.", '{ "each": { "lines": [ { "text": "{title}", "as": "lead" }, { "text": "{body}" } ] }, "columns": "auto", "min": 180 }'],
  ["Box", "Fill, tint, line, rounded corners and a speech tail.", '{ "box": { "text": "{body}" }, "fill": "accent", "tint": 0.12, "radius": 6, "pad": 8 }'],
  ["Printed bubble", "“turn” tilts it, in degrees. The corners and tail keep their shape as it grows.", '{ "box": { "text": "{body}" }, "shape": "slant-right", "turn": -2 }'],
  ["Artwork", "From the paper’s own pages. “with” puts words on it.", '{ "art": "mascot", "width": 74 }'],
  ["Overlap", "A gap below zero lays one part over the next. “front” keeps a part on top.", '{ "stack": [ { "art": "mascot", "front": true }, { "box": { "text": "{title}" }, "shape": "slant-left" } ], "gap": -14 }'],
  ["Two-tone heading", "The first words, or all but the last with -1, in another font and colour.", '{ "text": "{heading}", "as": "heading", "accent": { "words": -1, "font": "salted", "ink": "accent" } }'],
  ["By width", "The first part that suits the width is used.", '{ "choose": [ { "row": [ { "text": "{title}" }, { "text": "{body}" } ], "from": 300 }, { "stack": [ { "text": "{title}" }, { "text": "{body}" } ] } ] }'],
  ["Photo", "Left out when an entry has none.", '{ "photo": "{photo}", "ratio": 1 }'],
  ["Cut-out", "“stand” keeps a photo’s own shape, for a portrait with no background.", '{ "photo": "{photo}", "stand": true, "width": 120 }'],
  ["Bar", "Drawn to an entry’s figure.", '{ "bar": "{value}", "height": 8 }'],
];
/** A layout is a small tree of parts. It is read on every key; the page keeps the last one that works. */
function CodeEditor({ section, frame, S, put }: { section: any; frame: LiveFrame; S: any; put: (fields: object, label: string, key?: string) => void }) {
  const ready = () => section.code ?? S.printLayout(S.layoutCode(frame.slot?.drawn?.layout ?? "flow"));
  const [draft, setDraft] = useState<string | null>(null), source = draft ?? ready(), read = draft === null ? null : S.readLayout(draft);
  const type = (value: string) => { setDraft(value); if (S.readLayout(value).code) put({ code: value }, "change the layout code", "code"); };
  return (
    <Group title="Layout code" name="section-code">
      <p className="studio-muted">Shows the layout in use. Change it and the page follows. A new name in braces, such as {"{room}"}, becomes a field to fill in.</p>
      <textarea className="live-code" aria-label="Layout code" spellCheck={false} autoCapitalize="off" autoCorrect="off" rows={16} value={source} onChange={(e) => type(e.target.value)} />
      <p className={read?.error ? "live-code-error" : "studio-muted"} role="status">{read?.error ? `${read.error} The page keeps the last layout that worked.` : section.code ? "This section uses your code." : "This is a ready layout."}</p>
      <div className="live-row">
        <button type="button" className="btn btn-secondary" disabled={!read && !section.code} onClick={() => { if (read?.code) type(S.printLayout(read.code)); else if (!read) type(S.printLayout(S.readLayout(section.code).code)); }}>Tidy</button>
        <button type="button" className="btn btn-secondary" disabled={!section.code && draft === null} onClick={() => { setDraft(null); if (section.code) put({ code: undefined }, "go back to a ready layout"); }}>Back to a ready layout</button>
      </div>
      <details className="live-help"><summary>What a layout can hold</summary>
        <dl>{SNIPPETS.map(([name, about, code]) => <div key={name}><dt>{name}</dt><dd>{about}<code>{code}</code></dd></div>)}
          <div><dt>Kinds of text</dt><dd>{Object.entries(S.TEXT_ROLES as Record<string, string>).map(([key, label]) => <span key={key}><code className="live-inline">{key}</code> {label.toLowerCase()}{"; "}</span>)}</dd></div>
          <div><dt>Only sometimes</dt><dd>Any part takes “from” and “to” (width in points), and “if” or “unless” with a field name.<code>{'{ "text": "{meta}", "as": "meta", "if": "meta", "from": 200 }'}</code></dd></div>
          <div><dt>Heading and closing</dt><dd>Use the section’s own heading block, or its closing note.<code>{'{ "use": "head" }'}</code></dd></div>
          <div><dt>Shapes and artwork</dt><dd>“shape” takes {Object.keys(S.BUBBLES).join(", ")}. “art” takes {Object.keys(S.SECTION_ART).join(", ")}, and on a box goes behind the words. “grid” takes lines or dashes.</dd></div>
          <div><dt>Fonts</dt><dd>“font” on a text takes: {S.FONT_CHOICES.map((f: { key: string }) => f.key).join(", ")}.</dd></div></dl>
      </details>
    </Group>
  );
}

function SaveSection({ section, S, library, onNotice, fields }: { section: any; S: any; library: Props["library"]; onNotice: (text: string) => void; fields: { top: FieldDef[]; item: FieldDef[] } }) {
  const [name, setName] = useState(""), [busy, setBusy] = useState(false), exists = library.saved.some((s) => s.name.toLocaleLowerCase() === name.trim().toLocaleLowerCase());
  const save = async () => {
    setBusy(true);
    const { id: _id, starter: _starter, focus: _focus, aspect: _aspect, content, ...look } = section, sample = S.newSection(section.kind).content;
    // The design is saved, not this issue's words: a new section starts with the heading and sample entries.
    const ok = await library.save(name.trim(), { ...look, content: { ...sample, ...(content.heading ? { heading: content.heading } : {}), ...(content.kicker ? { kicker: content.kicker } : {}) } }, [...fields.item, ...fields.top].filter((f) => !f.photo));
    setBusy(false);
    if (ok) { onNotice(`“${name.trim()}” is saved. It is first in “Add a section” in every issue.`); setName(""); }
  };
  return <Group title="Save this design for other issues" name="section-save">
    <p className="studio-muted">Keeps the layout, look, type and heading. The words of this issue are not copied.</p>
    <div className="live-row"><label>Name<input type="text" maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="President answers, two columns" /></label><button type="button" className="btn btn-secondary" disabled={!name.trim() || busy} onClick={() => void save()}>{exists ? "Replace" : "Save"}</button></div>
  </Group>;
}
