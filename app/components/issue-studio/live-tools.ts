import { useEffect, useMemo, useRef, useState } from "react";
import { designCraftPhotoFields } from "../../../shared/designcraft-photo";

// The page modules are the same files the compiler, the browser worker and the tests use. They are
// served as they are from /public, so they are imported by address rather than bundled.
/* eslint-disable @typescript-eslint/no-explicit-any */
export type LiveRun = { x: number; text: string; family: string; size: number; spacing: number; colour: string };
export type LiveLine = { turn?: [number, number, number]; x: number; y: number; right: number; width: number; word: number; runs: LiveRun[] };
export type LiveFrame = {
  id: string; role: string; rect: [number, number, number, number]; slot: any; text?: string; articleIndex?: number; articleId?: string | null;
  lines?: LiveLine[]; overset?: number; last?: boolean; first?: boolean; type?: any; photo?: LivePhoto | null; photoIndex?: number | null; path?: string | null; assetRoot?: string;
  fit?: string; focus?: { x: number; y: number }; zoom?: number; crop?: number; ppi?: number; soft?: boolean; size?: { width: number; height: number };
  stroke?: { weight: number; colour: string } | null; label?: string; structured?: boolean;
  section?: boolean; over?: number | null; problem?: string; decor?: { rect?: [number, number, number, number]; points?: [number, number][]; colour?: string | null; stroke?: { weight: number; colour: string; dash?: number[] } | null; radius?: number; open?: boolean; curve?: ((number[] | null)[] | null)[] }[];
};
export type LivePhoto = { id: string; path: string; url: string; name: string; caption?: string; captionText?: string; credit?: string; rawCaption: string; rawCredit: string };
export type LiveArticle = { id: string; title: string; body: string; author: string; photos: LivePhoto[]; spare: LivePhoto[] };
export type LiveWarning = { level: "error" | "check" | "look" | "todo"; text: string; frame?: string | null; fix?: string };
export type LivePage = { more?: string[]; page: LiveSavedPage; frames: LiveFrame[]; story: Record<string, any>; warnings: LiveWarning[]; pageNumber: number; design: string | null; art: string | null };
export type LiveSavedPage = { id: string; pageNumber: number; template: any; articleIds: string[]; blocks: any[]; open?: boolean; [key: string]: any };
export type LiveModel = {
  design: string | null; pageBudget: number; pages: LiveSavedPage[]; placements: any[]; reservations: any[]; articles: Map<string, LiveArticle>; locked: string[];
  flows: Record<string, { pageIds: string[] }>; cover: any; overrides: any[]; info: any; notes?: string[]; unplaced?: { id: string; reason: string }[];
};
export type VariantItem = { key: string; label: string; detail?: string; current?: boolean; photo?: LivePhoto; settled?: boolean; adds?: boolean; group?: string; pageId?: string; edit: (model: LiveModel) => any };
export type VariantGroup = { key: string; title: string; note?: string | null; items: VariantItem[] };
export type Outcome = { error?: string; model?: LiveModel; pages?: LivePage[]; shown?: LivePage; ok?: boolean; text?: string };
export type ArtManifest = { art: Record<string, { file: string; number?: { x: number; top: number; fontFamily: string; fontStyle: string; size: number } }> };
export type LiveTools = { live: any; library: any; sizeOf: (photo: any) => { width: number; height: number } | null; photoFields: typeof designCraftPhotoFields; savedSections?: SavedSection[] };
export type SavedSection = { id: string; name: string; revision: number; section: any };
export type LiveModules = { room: any; issue: any; variants: any; sections: any; type: any; engine: { live: any; library: any }; art: ArtManifest };

const BASE = "/designcraft/";
let modules: Promise<LiveModules> | null = null;
function loadModules() {
  modules ??= (async () => {
    const load = (name: string) => import(/* @vite-ignore */ `${location.origin}${BASE}compiler/${name}`);
    const [{ default: markdownit }, engineModule, issue, variants, sections, type, room, art] = await Promise.all([
      import("markdown-it"), load("live-engine.js"), load("live-issue.js"), load("element-variants.js"), load("live-sections.js"), load("live-type.js"), load("make-room.js"),
      fetch(`${BASE}page-art/manifest.json`).then((r) => { if (!r.ok) throw new Error("Page artwork is unavailable"); return r.json(); }),
    ]);
    return { room, issue, variants, sections, type, art, engine: await engineModule.loadLiveEngine({ base: BASE, markdownit }) };
  })().catch((error) => { modules = null; throw error; });
  return modules;
}
export function useLiveModules() {
  const [value, setValue] = useState<LiveModules | null>(null), [error, setError] = useState(""), [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    setError("");
    loadModules().then((m) => !cancelled && setValue(m), (e) => !cancelled && setError(e instanceof Error ? e.message : String(e)));
    return () => { cancelled = true; };
  }, [attempt]);
  return { modules: value, error, retry: () => setAttempt((n) => n + 1) };
}

export const fileUrl = (path: string, width?: number) => `/api/files/${path.split("/").map(encodeURIComponent).join("/")}${width ? `?w=${width}` : ""}`;
type Size = { width: number; height: number } | null;
const sizes = new Map<string, Size>();
/** A photo's true pixel size. The header is enough for JPEG and PNG, so the download stops there. */
async function readSize(path: string, imageSize: (bytes: Uint8Array) => Size): Promise<Size> {
  const response = await fetch(fileUrl(path));
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  let bytes = new Uint8Array(0);
  for (;;) {
    const { done, value } = await reader.read();
    if (value) { const next = new Uint8Array(bytes.length + value.length); next.set(bytes); next.set(value, bytes.length); bytes = next; }
    const size = bytes.length > 32 ? imageSize(bytes) : null;
    if (size) { void reader.cancel().catch(() => {}); return size; }
    if (done) break;
  }
  try { const image = await createImageBitmap(new Blob([bytes as BlobPart])); const size = { width: image.width, height: image.height }; image.close(); return size; } catch { return null; }
}
export function usePhotoSizes(files: { id: string; path: string }[]) {
  const key = files.map((f) => f.path).join("|"), [ready, setReady] = useState(""), list = useRef(files);
  list.current = files;
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { imageSize } = await import(/* @vite-ignore */ `${location.origin}${BASE}compiler/photo-fit.js`);
      const queue = list.current.filter((f) => !sizes.has(f.path));
      await Promise.all(Array.from({ length: 6 }, async () => { for (let f = queue.shift(); f && !cancelled; f = queue.shift()) sizes.set(f.path, await readSize(f.path, imageSize).catch(() => null)); }));
      if (!cancelled) setReady(key);
    })();
    return () => { cancelled = true; };
  }, [key]);
  return { ready: ready === key, sizeById: useMemo(() => new Map(files.map((f) => [f.id, sizes.get(f.path) ?? null])), [ready, key]) }; // eslint-disable-line react-hooks/exhaustive-deps
}
export const makeTools = (m: LiveModules, sizeById: Map<string, Size>): LiveTools => ({ live: m.engine.live, library: m.engine.library, sizeOf: (photo) => (photo ? sizeById.get(photo.id) ?? null : null), photoFields: designCraftPhotoFields });

/** Try variants in small slices so typing and scrolling stay smooth. Restarts when the page changes. */
export function useOutcomes(items: VariantItem[], run: (item: VariantItem) => Outcome, version: unknown) {
  const [state, setState] = useState<{ version: unknown; results: Map<string, Outcome> }>({ version: null, results: new Map() });
  const keys = items.map((i) => i.key).join("|"), latest = useRef({ items, run });
  latest.current = { items, run };
  const cache = useRef<{ version: unknown; results: Map<string, Outcome> }>({ version: null, results: new Map() });
  useEffect(() => {
    if (cache.current.version !== version) cache.current = { version, results: new Map() };
    const { results } = cache.current;
    let timer: ReturnType<typeof setTimeout>, cancelled = false;
    const step = () => {
      const began = performance.now(), left = latest.current.items.filter((i) => !results.has(i.key));
      for (const item of left) {
        try { results.set(item.key, latest.current.run(item)); } catch (error) { results.set(item.key, { error: error instanceof Error ? error.message : "This variant could not be drawn" }); }
        if (performance.now() - began > 14) break;
      }
      if (cancelled) return;
      setState({ version, results: new Map(results) });
      if (latest.current.items.some((i) => !results.has(i.key))) timer = setTimeout(step, 8);
    };
    timer = setTimeout(step, 30);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [keys, version]);
  return state.version === version ? state.results : new Map<string, Outcome>();
}

/** Sections the paper has saved for later issues. The older designer's templates have no layout and are left out. */
export function useSavedSections(onError: (text: string) => void) {
  const [saved, setSaved] = useState<SavedSection[]>([]);
  useEffect(() => {
    let cancelled = false;
    fetch("/api/issue-section-templates").then((r) => (r.ok ? r.json() : { templates: [] })).then(({ templates }) => {
      if (cancelled) return;
      setSaved((templates ?? []).flatMap((t: any) => { try { return t.definition ? [{ id: t.id, name: t.name, revision: t.revision, section: JSON.parse(t.definition) }] : []; } catch { return []; } }));
    }, () => {});
    return () => { cancelled = true; };
  }, []);
  const save = async (name: string, section: any, fields: { label: string; multiline?: boolean }[]) => {
    const existing = saved.find((s) => s.name.toLocaleLowerCase() === name.toLocaleLowerCase()), labels = new Map(fields.map((f) => [f.label.toLocaleLowerCase(), { label: f.label.slice(0, 80), multiline: !!f.multiline, required: false }]));
    try {
      const response = await fetch("/api/issue-section-templates", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: existing?.id ?? crypto.randomUUID(), name, revision: existing?.revision ?? 0, fields: [...labels.values()].slice(0, 12), definition: JSON.stringify(section) }) });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      setSaved((list) => [...list.filter((s) => s.id !== result.template.id), { id: result.template.id, name: result.template.name, revision: result.template.revision, section }]);
      return true;
    } catch (error) { onError(error instanceof Error && error.message ? error.message : "The section was not saved."); return false; }
  };
  return { saved, save };
}
