import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { AlertTriangle, ArrowLeft, ArrowRight, Check, Download, FileText, MoreHorizontal, Save, LockKeyhole, Plus, Redo2, Search, Undo2, Wand2, X } from "lucide-react";
import type { IssueStudioReservation, IssueStudioState } from "../../../shared/issue-studio";
import { hasPassedApproval } from "../../../shared/model";
import type { IssueStudioView } from "~/lib/issue-studio";
import { getIssueById } from "~/lib/queries";
import { Link } from "@tanstack/react-router";
import { Combobox } from "~/components/Combobox";
import { StatusBadge } from "~/components/Layout";
import { mergePlannerRecipe } from "./state";
import { PageView, frameName, selectable, type PageViewProps } from "./PageView";
import { SectionPanel } from "./SectionPanel";
import { StoryPicker, count, type FoundStory } from "./StoryPicker";
import { AD_SHAPES, overlaps, type Rect } from "./ad-shapes";
import { makeTools, useLiveModules, useOutcomes, usePhotoSizes, useSavedSections, type LiveArticle, type LiveFrame, type LiveModel, type LiveModules, type LivePage, type LiveTools, type LiveWarning, type Outcome, type VariantGroup, type VariantItem } from "./live-tools";
import "./live.css";

/** Phones and small tablets show the choices in a sheet under the page. */
function usePhone() {
  const [phone, setPhone] = useState(() => typeof matchMedia === "function" && matchMedia("(max-width: 900px)").matches);
  useEffect(() => { const query = matchMedia("(max-width: 900px)"), change = () => setPhone(query.matches); change(); query.addEventListener("change", change); return () => query.removeEventListener("change", change); }, []);
  return phone;
}
type Step = { model: LiveModel; label: string };
const STYLES = [{ value: "house", label: "House type" }, { value: "print", label: "October 2025 print" }, { value: "compact", label: "Compact, more words per page" }, { value: "open", label: "Open, fewer words per page" }];
const styleSpec = (key: string) => ({ print: { body: { size: 9.7, leading: 11.6, indent: 4.5, gap: 0 }, byline: "caps", caption: "print" }, compact: { body: { size: 9.1, leading: 11, indent: 4.5, gap: 0 } }, open: { body: { size: 10.5, leading: 14, gap: 5 } } })[key] ?? {};
const signature = (state: IssueStudioState) => JSON.stringify([state.plannerState?.savedPages ?? null, (state.plannerState?.issueBundle as { layoutPlan?: unknown })?.layoutPlan ?? null, state.placements, state.reservations, state.pages.map((p) => [p.id, !!p.locked]), state.pageBudget, state.houseStyle]);

export type LivePagesProps = {
  view: IssueStudioView; state: IssueStudioState; busy: boolean; dirty: boolean; notice: string;
  onState: (update: (state: IssueStudioState) => IssueStudioState) => void; onNotice: (text: string) => void;
  onArticleText: (articleId: string, content: string) => Promise<boolean>; onCheck: () => void; onSave: () => void; proof?: string | null; onInDesign: () => void;
  /** Beside the message: takes back the move it describes. */
  noticeAction?: ReactNode;
  /** Moves a story into this issue. */
  onAdd: (story: FoundStory) => Promise<boolean>;
  /** What to open on: a page, or Find room for a story. */
  focus?: { page?: number; room?: string };
};

export function LivePages(props: LivePagesProps) {
  const { modules, error, retry } = useLiveModules();
  const files = useMemo(() => props.view.articles.flatMap((a) => a.attachments.filter((x) => ["photo", "graphic"].includes(x.attachmentType)).map((x) => ({ id: x.id, path: x.filePath }))), [props.view.articles]);
  const { ready, sizeById } = usePhotoSizes(files), issueId = props.view.issue.id;
  // Covers and datelines print the volume number, which the studio view does not carry.
  const [volume, setVolume] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    let cancelled = false;
    getIssueById({ data: { id: issueId } }).then((r) => !cancelled && setVolume(r.issue?.volume.volumeNumber ?? null), () => !cancelled && setVolume(null));
    return () => { cancelled = true; };
  }, [issueId]);
  if (error) return <div className="studio-empty" role="alert">The page view could not start: {error} <button className="btn btn-secondary" onClick={retry}>Try again</button></div>;
  // A story added here brings new photos. The editor stays open while their sizes are read.
  const started = useRef(false);
  if (modules && ready && volume !== undefined) started.current = true;
  if (!modules || volume === undefined || !started.current) return <div className="studio-empty" role="status">Preparing the pages: fonts, layouts and {files.length} photo{files.length === 1 ? "" : "s"}…</div>;
  return <LiveEditor {...props} volume={volume} modules={modules} sizeById={sizeById} photosReady={ready} />;
}

function LiveEditor({ view, state, busy, dirty, notice, onState, onNotice, onArticleText, onCheck, onSave, onInDesign, proof, noticeAction, onAdd, focus, modules, sizeById, photosReady, volume }: LivePagesProps & { photosReady: boolean; volume: number | null; modules: LiveModules; sizeById: Map<string, { width: number; height: number } | null> }) {
  const { issue: I, variants: V, sections: S, art } = modules, library = useSavedSections(onNotice);
  const tools: LiveTools = useMemo(() => ({ ...makeTools(modules, sizeById), savedSections: library.saved }), [modules, sizeById, library.saved]);
  const [textDrafts, setTextDrafts] = useState<Record<string, string>>({});
  const sources = useMemo(() => view.articles.map((a) => (a.id in textDrafts ? { ...a, content: textDrafts[a.id] } : a)), [view.articles, textDrafts]);
  const info = useMemo(() => ({
    id: view.issue.id, title: view.issue.title ?? "", number: view.issue.issueNumber, ...(volume ? { volume } : {}),
    ...(view.issue.releaseDate ? { date: new Date(view.issue.releaseDate).toISOString().slice(0, 10), year: new Date(view.issue.releaseDate).getUTCFullYear() } : {}),
  }), [view.issue, volume]);

  // The studio state is the record; the model is its working form. A model this view wrote is kept
  // as it is, so its history and drawn pages survive a save.
  const known = useRef<{ signature: string; model: LiveModel } | null>(null);
  const [past, setPast] = useState<Step[]>([]), [future, setFuture] = useState<Step[]>([]);
  const model: LiveModel = useMemo(() => {
    const current = signature(state);
    if (known.current?.signature === current) return I.withArticles({ ...known.current.model, info }, sources, tools);
    const opened = I.openIssue({ state, sources, info, tools });
    known.current = { signature: current, model: opened };
    return opened;
  }, [state, sources, info, tools, I]);
  const latest = useRef(model);
  latest.current = model;

  const write = useCallback((next: LiveModel) => {
    onState((value) => {
      const merged = mergePlannerRecipe({ ...value, pageBudget: next.pageBudget, placements: next.placements, reservations: next.reservations } as IssueStudioState, I.toRecipe(next, value.plannerState));
      const result = { ...merged, pages: merged.pages.map((p) => ({ ...p, locked: next.locked.includes(p.id) })) };
      known.current = { signature: signature(result), model: next };
      return result;
    });
  }, [I, onState]);
  const coalesce = useRef({ key: "", at: 0 });
  const commit = useCallback((next: LiveModel, label: string, key = "") => {
    const now = Date.now(), joined = key && coalesce.current.key === key && now - coalesce.current.at < 1500;
    coalesce.current = { key, at: now };
    if (!joined) setPast((list) => [...list.slice(-59), { model: latest.current, label }]);
    setFuture([]);
    write(next);
  }, [write]);
  // Stories may have joined the issue since a step was recorded; it keeps them, on no page.
  const withStories = (m: LiveModel): LiveModel => ({ ...m, placements: latest.current.placements.map((p) => m.placements.find((o) => o.articleId === p.articleId) ?? { ...p, pageIds: [] }) });
  const present = view.articles.map((a) => a.id).join(), was = useRef(present);
  useEffect(() => { const left = was.current.split(",").some((id) => id && !present.split(",").includes(id)); was.current = present; if (left) { setPast([]); setFuture([]); } }, [present]);
  const undo = () => { const step = past.at(-1); if (!step) return; setPast(past.slice(0, -1)); setFuture([...future, { model: latest.current, label: step.label }]); write(withStories(step.model)); onNotice(`Undid: ${step.label}`); };
  const redo = () => { const step = future.at(-1); if (!step) return; setFuture(future.slice(0, -1)); setPast([...past, { model: latest.current, label: step.label }]); write(withStories(step.model)); onNotice(`Redid: ${step.label}`); };

  // Bookings can change in the plan tab. Unlocked pages follow them.
  const mismatched = useMemo(() => model.pages.filter((p) => {
    const booked = model.reservations.filter((r) => r.pageNumber === p.pageNumber), slots = p.template.slots.filter((s: { id: string }) => /^studio-reservation-[^]*(?<!-background|-artwork)$/.test(s.id));
    return booked.length !== slots.length || booked.some((r) => { const slot = slots.find((s: { id: string }) => s.id === `studio-reservation-${r.id}`), [x, y, w, h] = r.rect; return !slot || JSON.stringify(slot.rect) !== JSON.stringify([x, y, x + w, y + h]) || !!slot.asset !== !!r.artworkPath; });
  }), [model]);
  useEffect(() => {
    const free = mismatched.filter((p) => !I.isProtected(model, p));
    if (free.length && !busy) commit(I.settle(model, free.map((p) => p.id), tools), "fit pages around changed bookings");
  }, [mismatched]); // eslint-disable-line react-hooks/exhaustive-deps

  // A story taken out or a photo unticked in the plan leaves its page to be laid out again.
  const broken = useMemo(() => modules.room.brokenPages(model), [model, modules]);
  useEffect(() => {
    if (busy || !(broken.lost.length + broken.bare.length)) return;
    const mended = modules.room.mendPages(model, tools), numbers: number[] = mended.numbers;
    commit(mended.model, "lay out pages again after changes in the plan");
    onNotice(`${numbers.length === 1 ? `Page ${numbers[0]} was` : `Pages ${numbers.join(", ")} were`} laid out again after changes in the plan.`);
  }, [broken, busy]); // eslint-disable-line react-hooks/exhaustive-deps

  const pages: LivePage[] = useMemo(() => I.layoutIssue(model, tools), [model, tools, I]);
  const [pageId, setPageId] = useState<string | null>(() => model.pages.find((p) => p.pageNumber === focus?.page)?.id ?? null), [frameId, setFrameId] = useState<string | null>(null), [spread, setSpread] = useState(false), [large, setLarge] = useState(false), [preview, setPreview] = useState<Outcome | null>(null), [style, setStyle] = useState("house"), [font, setFont] = useState(""), [progress, setProgress] = useState("");
  const [panel, setPanel] = useState<"variants" | "checks" | "room" | "add">(focus?.room ? "room" : "variants"), [roomFor, setRoomFor] = useState<string | null>(focus?.room ?? null), [fixing, setFixing] = useState<{ pageId: string; articleId: string } | null>(null);
  const shown = pages.find((p) => p.page.id === pageId) ?? pages[0], frame = shown?.frames.find((f) => f.id === frameId) ?? null, page = shown?.page;
  const root = useRef<HTMLDivElement>(null);
  const phone = usePhone(), [sheetOpen, setSheet] = useState(!!focus?.room), [menu, setMenu] = useState(false);
  const select = (id: string, next: string | null = null) => { setPageId(id); setFrameId(next); setPreview(null); setPanel("variants"); setFixing(null); setSheet(!!next); };
  // With the sheet open, keep the selected thing in the part of the page that still shows.
  useEffect(() => {
    if (!phone || !sheetOpen) return;
    const target = root.current?.querySelector(".live-stage .live-hit.selected") ?? root.current?.querySelector(".live-stage .live-page"), top = 118, bottom = window.innerHeight * 0.5 - 12;
    if (!target) return;
    const box = target.getBoundingClientRect();
    if (box.top < top || box.bottom > bottom) window.scrollBy({ top: box.height > bottom - top ? box.top - top : box.top + box.height / 2 - (top + bottom) / 2, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  }, [phone, sheetOpen, frameId, pageId]);
  useEffect(() => {
    if (!menu) return;
    const away = (event: globalThis.PointerEvent) => { if (!(event.target as Element).closest(".live-options, .live-menu-button, [role=listbox]")) setMenu(false); };
    document.addEventListener("pointerdown", away);
    return () => document.removeEventListener("pointerdown", away);
  }, [menu]);
  const protectedPage = page ? I.isProtected(model, page) : false;
  const numberFamily = useCallback((family: string, face: string) => modules.type.faceOf(family, face), [modules]);
  const draw: Pick<PageViewProps, "art" | "numberFamily"> = { art, numberFamily };

  const newStyle = { ...styleSpec(style), ...(font ? { font } : {}) };
  const fonts = [{ value: "", label: "The design’s own" }, ...S.FONT_CHOICES.map((f: { key: string; label: string; note?: string }) => ({ value: f.key, label: f.note ? `${f.label} (${f.note.toLowerCase()})` : f.label }))];
  const draft = async () => {
    setProgress("Reading the stories…");
    await new Promise((resolve) => setTimeout(resolve, 30));
    try {
      const ready = I.freshenUnplaced(model, sources, tools), result = I.draftIssue(ready.model, tools, { style: newStyle });
      result.model.notes = result.notes = [...ready.notes, ...result.notes];
      const placed = [...model.articles.keys()].filter((id) => I.flowOf(result.model, id).length).length;
      commit(result.model, model.pages.length ? "draft the issue again" : "draft the issue");
      select(result.model.pages[0].id);
      onNotice(`Drafted ${result.model.pages.length} pages with ${placed} of ${model.articles.size} stories. ${[...result.notes].join(" ")}${result.unplaced.length ? ` ${result.unplaced.length} not placed.` : ""}`);
    } catch (error) { onNotice(error instanceof Error ? `The draft stopped: ${error.message}` : "The draft stopped"); } finally { setProgress(""); }
  };

  const edit = (change: (m: LiveModel) => LiveModel | { model: LiveModel; error: string | null }, label: string, { settle = true, key = "", at = page?.id }: { settle?: boolean; key?: string; at?: string } = {}) => {
    const result = change(latest.current) as LiveModel & { model?: LiveModel; error?: string | null; lost?: any[]; note?: string };
    if (result.model) { if (result.error) { onNotice(result.error); return; } commit(result.model, label, key); if (result.note) onNotice(`Done: ${result.note}.`); if (result.lost?.length) onNotice(`This took ${result.lost.length === 1 ? "a section" : `${result.lost.length} sections`} off the pages with the story. Undo brings ${result.lost.length === 1 ? "it" : "them"} back.`); return; }
    let next: LiveModel = I.withArticles(result, sources, tools);
    if (settle && at) next = I.settle(next, next.pages.filter((p, i) => p !== latest.current.pages[i] || p.id === at).map((p) => p.id), tools);
    commit(next, label, key);
  };
  const apply = (outcome: Outcome, label: string) => { if (outcome.model) { commit(outcome.model, label); setPreview(null); } };

  const problems = pages.flatMap((p) => p.warnings.map((w) => ({ ...w, page: p }))), errors = problems.filter((w) => w.level === "error");
  const stale = model.placements.filter((p) => p.stale && p.included !== false), missing = model.pageBudget - model.pages.length;
  const unplaced = [...model.articles.values()].filter((a) => !I.flowOf(model, a.id).length);

  const roomStory = panel === "room" ? unplaced.find((a) => a.id === roomFor) ?? null : null;
  const findRoom = (id: string) => { setRoomFor(id); setPanel("room"); setFrameId(null); setFixing(null); setPreview(null); setSheet(true); onNotice(""); };
  const statusOf = (id: string) => { const status = view.articles.find((a) => a.id === id)?.internalStatus; return hasPassedApproval(status) ? "" : status || "No status"; };

  // Adding from here can also put the story on the page in view.
  const [adding, setAdding] = useState<"page" | "later">("later"), [arriving, setArriving] = useState<{ id: string; title: string; pageId: string } | null>(null);
  const takesStories = !!page && page.template.kind !== "cover" && !protectedPage, onThisPage = adding === "page" && takesStories;
  const openPicker = () => { setAdding(takesStories && !page!.articleIds.length ? "page" : "later"); setPanel("add"); setFrameId(null); setFixing(null); setPreview(null); setSheet(true); setMenu(false); };
  const addStory = async (story: FoundStory) => { const at = onThisPage ? page!.id : null, done = await onAdd(story); if (done && at) setArriving({ id: story.id, title: story.title, pageId: at }); return done; };
  useEffect(() => {
    if (!arriving || busy || !photosReady || !model.articles.has(arriving.id)) return;
    setArriving(null);
    const at = model.pages.find((p) => p.id === arriving.pageId);
    if (!at || I.isProtected(model, at)) return;
    const made = I.placeStories(model, tools, at.id, [...at.articleIds, arriving.id], { style: newStyle });
    if (made.error) { findRoom(arriving.id); onNotice(`“${arriving.title}” is in this issue now, but it does not fit on page ${at.pageNumber}. Choose one of these places.`); return; }
    commit(made.model, `add “${arriving.title}” to page ${at.pageNumber}`);
    onNotice(`“${arriving.title}” is in this issue now, on page ${at.pageNumber}.`);
  }, [arriving, busy, photosReady, model]); // eslint-disable-line react-hooks/exhaustive-deps
  const whereIs = (id: string) => { const run = I.flowOf(model, id).map((x: string) => model.pages.find((p) => p.id === x)?.pageNumber); return !model.articles.has(id) ? "held back" : run.length ? `page ${run.join(", ")}` : model.pages.length ? "on no page" : "waiting for the first draft"; };
  const picker = <StoryPicker view={view} busy={busy} focus={!phone} onAdd={addStory} whereIs={whereIs} onShow={(id) => { const at = I.flowOf(model, id)[0]; if (at) select(at); else if (model.articles.has(id) && model.pages.length) findRoom(id); else onNotice("It takes no page yet. The Plan tab has its choices."); }}>
    {takesStories && <div className="picker-target" role="group" aria-label="Where an added story goes"><button type="button" aria-pressed={onThisPage} onClick={() => setAdding("page")}>Onto page {shown.pageNumber}</button><button type="button" aria-pressed={!onThisPage} onClick={() => setAdding("later")}>Find a page later</button></div>}
  </StoryPicker>;

  const dragPhoto = (event: PointerEvent<SVGElement>, f: LiveFrame) => {
    if (!f.size || !page || protectedPage || f.fit === "contain") return;
    const svg = (event.target as SVGElement).ownerSVGElement!, start = { x: event.clientX, y: event.clientY }, per = 756 / svg.getBoundingClientRect().width, [x, y, r, b] = f.rect, w = r - x, h = b - y;
    const scale = Math.max(w / f.size.width, h / f.size.height) * (f.zoom ?? 1), iw = f.size.width * scale, ih = f.size.height * scale, focus = f.focus ?? { x: 0.5, y: 0.5 }, half = (n: number, full: number) => Math.max(n / 2 / full, Math.min(1 - n / 2 / full, 0.5));
    const from = { x: Math.max(w / 2 / iw, Math.min(1 - w / 2 / iw, focus.x)) || half(w, iw), y: Math.max(h / 2 / ih, Math.min(1 - h / 2 / ih, focus.y)) || half(h, ih) };
    (event.target as SVGElement).setPointerCapture(event.pointerId);
    let moved = false;
    const move = (e: globalThis.PointerEvent) => {
      const dx = (e.clientX - start.x) * per, dy = (e.clientY - start.y) * per;
      if (!moved && Math.hypot(dx, dy) < 3) return;
      moved = true;
      const next = { x: Math.round(Math.max(0, Math.min(1, from.x - dx / iw)) * 1000) / 1000, y: Math.round(Math.max(0, Math.min(1, from.y - dy / ih)) * 1000) / 1000 };
      edit((m) => (f.id === "cover-photo" ? V.setCover(m, { focus: next }) : V.setPhoto(m, page.id, f.articleIndex ?? 0, f.photoIndex, { focus: next }, f.id)), "move the photo in its frame", { settle: f.id !== "cover-photo", key: "drag" + f.id });
    };
    const up = () => { event.target.removeEventListener("pointermove", move as EventListener); event.target.removeEventListener("pointerup", up); event.target.removeEventListener("pointercancel", up); };
    event.target.addEventListener("pointermove", move as EventListener); event.target.addEventListener("pointerup", up); event.target.addEventListener("pointercancel", up);
  };

  const keys = (event: React.KeyboardEvent) => {
    const typing = (event.target as HTMLElement).closest("input, textarea, [contenteditable]");
    if (event.key === "Escape" && !typing) { setFrameId(null); setPreview(null); setSheet(false); setMenu(false); return; }
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "z" && !typing) { event.preventDefault(); if (event.shiftKey) redo(); else undo(); }
    if (!typing && !event.metaKey && !event.ctrlKey && shown && (event.key === "PageDown" || event.key === "PageUp")) { event.preventDefault(); const next = pages[pages.indexOf(shown) + (event.key === "PageDown" ? 1 : -1)]; if (next) select(next.page.id); }
  };

  if (!model.pages.length) return (
    <section className="live-start">
      <h2>Start the issue</h2>
      <p>{model.articles.size} stor{model.articles.size === 1 ? "y" : "ies"} and {[...model.articles.values()].reduce((n, a) => n + (a.photos.length || a.spare.length), 0)} photos are ready for {model.pageBudget} pages{model.reservations.length ? `, around ${model.reservations.length} booked space${model.reservations.length === 1 ? "" : "s"}` : ""}. The draft places every story it can, and you change anything after that.</p>
      <div className="live-row"><label>Type<Combobox value={style} onChange={setStyle} options={STYLES} /></label><label>Headline font<Combobox value={font} onChange={setFont} options={fonts} /></label></div>
      <div className="live-row">        <button className="btn btn-primary" disabled={busy || !!progress || !model.articles.size} onClick={() => void draft()}><Wand2 size={15} /> {progress || "Draft the issue"}</button>
        </div>
      <h3>{model.articles.size ? "Add more stories" : "Add stories"}</h3>
      {picker}
    </section>
  );

  const inDesign = <button className="btn btn-secondary live-indesign" aria-label="Download for InDesign" disabled={busy || missing !== 0 || !!stale.length} title="An InDesign file (IDML) with its fonts and pictures" onClick={() => { setMenu(false); if (errors.length && (dirty || !proof)) { setPanel("checks"); setSheet(true); onNotice(`${errors.length} thing${errors.length === 1 ? "" : "s"} would stop the InDesign file. ${errors.length === 1 ? "It is" : "They are"} listed in the checks.`); } else onInDesign(); }}><Download size={15} /> InDesign</button>;
  const facing = spread && shown.pageNumber > 1 ? pages.find((p) => p.pageNumber === (shown.pageNumber % 2 === 0 ? shown.pageNumber + 1 : shown.pageNumber - 1)) : null;
  const sheet = (preview?.pages ?? pages), stage = (facing ? [shown, facing].sort((a, b) => a.pageNumber - b.pageNumber) : [shown]).map((p) => sheet.find((s) => s.page.id === p.page.id) ?? p);
  return (
    <div className="live" data-sheet={phone && sheetOpen ? "open" : undefined} ref={root} onKeyDown={keys}>
      <div className="live-toolbar" role="toolbar" aria-label="Page tools">
        <button className="btn btn-secondary" aria-label="Undo" onClick={undo} disabled={busy || !past.length} title={past.length ? `Undo: ${past.at(-1)!.label}` : "Nothing to undo"}><Undo2 size={15} /></button>
        <button className="btn btn-secondary" aria-label="Redo" onClick={redo} disabled={busy || !future.length} title={future.length ? `Redo: ${future.at(-1)!.label}` : "Nothing to redo"}><Redo2 size={15} /></button>
        <button className={`btn btn-secondary live-add-button${panel === "add" ? " active" : ""}`} aria-pressed={panel === "add"} aria-label="Add stories" onClick={() => { if (panel === "add" && (!phone || sheetOpen)) { setPanel("variants"); setSheet(false); } else openPicker(); }}><Plus size={15} /><span className="live-wide">Add stories</span></button>
        <div className="live-options" id="live-options" data-open={menu}>
          <label className="live-toggle live-facing"><input type="checkbox" checked={spread} onChange={(e) => setSpread(e.target.checked)} /> Facing pages</label>
          <label className="live-toggle"><input type="checkbox" checked={large} onChange={(e) => setLarge(e.target.checked)} /> Enlarge</label>
          <label className="live-style" title="Used when you draft again, and for stories you add">Draft type<Combobox value={style} onChange={setStyle} options={STYLES} /></label>
          <label className="live-style" title="Used when you draft again, and for stories you add">Draft headlines<Combobox value={font} onChange={setFont} options={fonts} /></label>
          {phone && inDesign}
          <button className="btn btn-secondary" disabled={busy || !!progress} onClick={() => { setMenu(false); void draft(); }} title="Locked pages and stories stay as they are"><Wand2 size={15} /> {progress || "Draft again"}</button>
        </div>
        <button className={`btn btn-secondary live-notes-button${panel === "checks" ? " active" : ""}`} aria-pressed={panel === "checks"} aria-label={errors.length ? `${errors.length} to fix` : `${problems.length} note${problems.length === 1 ? "" : "s"}`} onClick={() => { const next = panel === "checks" && (!phone || sheetOpen) ? "variants" : "checks"; setPanel(next); setSheet(next === "checks"); }}><AlertTriangle size={15} /> {errors.length || problems.length}<span className="live-wide">{errors.length ? "to fix" : problems.length === 1 ? "note" : "notes"}</span></button>
        <button className={`btn btn-secondary live-menu-button${menu ? " active" : ""}`} aria-label="More tools" title="View, draft settings and drafting again" aria-expanded={menu} aria-controls="live-options" onClick={() => setMenu(!menu)}><MoreHorizontal size={17} /></button>
        <span className="live-spacer" />
        {dirty && <button className="btn btn-secondary live-narrow active" aria-label="Save changes" title="Save changes" disabled={busy} onClick={onSave}><Save size={17} /></button>}
        {proof && !dirty && !busy && <a className="btn btn-secondary" href={proof} target="_blank" rel="noreferrer"><FileText size={15} /> Open<span className="live-wide">the PDF</span></a>}
        {!phone && inDesign}
        <button className="btn btn-primary" aria-label={dirty ? "Save and make the PDF" : "Make the PDF"} disabled={busy || missing !== 0 || !!stale.length} onClick={() => { if (errors.length) { setPanel("checks"); setSheet(true); onNotice(`${errors.length} thing${errors.length === 1 ? "" : "s"} would stop the PDF. ${errors.length === 1 ? "It is" : "They are"} listed in the checks.`); } else onCheck(); }} title="Builds the whole issue in DesignCraft and returns the PDF">{busy ? "Working…" : <><span className="live-wide">{dirty ? "Save and make the PDF" : "Make the PDF"}</span><span className="live-narrow">PDF</span></>}</button>
      </div>
      <div className="studio-message" role="status">{notice && <p className="live-notice">{notice}{noticeAction}</p>}</div>
      {missing > 0 && <p className="studio-stale" role="alert">{model.pages.length} of {model.pageBudget} pages exist. <button className="btn btn-secondary" onClick={() => { const next = { ...model, pages: [...model.pages] }; for (let n = 1; n <= model.pageBudget; n++) if (!next.pages.some((p) => p.pageNumber === n)) next.pages.push(I.openPage(next, tools, `page-${crypto.randomUUID()}`, n)); next.pages.sort((a, b) => a.pageNumber - b.pageNumber); commit(next, "add open pages"); }}>Add {missing} open page{missing === 1 ? "" : "s"}</button></p>}
      {missing < 0 && <p className="studio-stale" role="alert">There are {-missing} more pages than the page budget. Raise the budget in the plan, or draft again.</p>}
      {stale.filter((p) => I.flowOf(model, p.articleId).length).map((p) => <p className="studio-stale" role="alert" key={p.articleId}>“{model.articles.get(p.articleId)?.title ?? "A story"}” changed after it was placed. The page shows the current text. <button className="btn btn-secondary" disabled={!!p.locked} onClick={() => { const id = p.articleId; edit((m) => V.editPlacement(m, id, { sourceRevision: p.currentSourceRevision, stale: false }), "accept the changed text", { at: I.flowOf(model, id)[0] }); }}>Use the current text</button></p>)}
      <div className="live-main">
        <nav className="live-strip" aria-label="Pages">
          {pages.map((p) => { const bad = p.warnings.filter((w) => w.level === "error").length, look = p.warnings.length - bad, locked = I.isProtected(model, p.page);
            return <button key={p.page.id} className={`live-thumb${p === shown ? " selected" : ""}`} aria-current={p === shown ? "page" : undefined} aria-label={`Page ${p.pageNumber}: ${p.page.articleIds.map((id) => model.articles.get(id)?.title).join(", ") || p.page.template.name}${bad ? `, ${bad} to fix` : ""}`} onClick={() => select(p.page.id)}
              draggable={!locked && p.page.template.kind !== "cover"} onDragStart={(e) => e.dataTransfer.setData("text/ote-page", p.page.id)} onDragOver={(e) => { if (e.dataTransfer.types.includes("text/ote-page")) e.preventDefault(); }} onDrop={(e) => { const id = e.dataTransfer.getData("text/ote-page"); if (id && id !== p.page.id) { e.preventDefault(); edit((m) => I.movePage(m, tools, id, p.pageNumber), `exchange two pages`); } }}>
              <PageView set={p} {...draw} greek imageWidth={240} />
              <span>{p.pageNumber}{locked && <LockKeyhole size={11} />}{bad > 0 && <b className="bad">{bad}</b>}{!bad && look > 0 && <b>{look}</b>}</span>
            </button>; })}
        </nav>
        <div className="live-stage" data-spread={!!facing}>
          <div className="live-stage-heading">
            <button className="btn btn-ghost live-narrow" aria-label="Previous page" disabled={shown === pages[0]} onClick={() => select(pages[pages.indexOf(shown) - 1].page.id)}><ArrowLeft size={17} /></button>
            <h2>Page {shown.pageNumber}</h2><span>{page!.template.name}{preview ? " · preview" : ""}{preview?.text ? `: ${preview.text}` : ""}</span>
            <button className="btn btn-ghost live-narrow" aria-label="Next page" disabled={shown === pages.at(-1)} onClick={() => select(pages[pages.indexOf(shown) + 1].page.id)}><ArrowRight size={17} /></button>
          </div>
          <div className={`live-sheets${large ? " large" : ""}`}>{stage.map((p) => <PageView key={p.page.id} set={p} {...draw} marks selected={p.page.id === page!.id ? frameId : null} onSelect={(f) => select(p.page.id, f?.id ?? null)} onPhotoDrag={p.page.id === page!.id ? dragPhoto : undefined} />)}</div>
          <button className="btn btn-secondary live-narrow live-page-options" onClick={() => { setFrameId(null); setPanel("variants"); setSheet(true); }}>Layouts and options for page {shown.pageNumber}</button>
          <p className="studio-muted">{phone ? "Tap" : "Click"} anything on the page to change it. Drag a selected photo to move it in its frame.</p>
          <section className="live-tray" aria-labelledby="live-tray">
            <header><div><h3 id="live-tray">{unplaced.length ? `${count(unplaced.length, "story", "stories")} with no page` : "Every story has a page"}</h3>{unplaced.length > 0 && <p>They will not print until they have one.</p>}</div><button className="btn btn-secondary" onClick={openPicker}><Plus size={14} /> Add stories</button></header>
            {unplaced.length > 0 && <ul>{unplaced.map((a) => <li key={a.id} className={roomStory?.id === a.id ? "active" : undefined}>
              <div><strong>{a.title}</strong><small>{model.unplaced?.find((u) => u.id === a.id)?.reason ?? "Waiting for a page"}</small></div>
              {statusOf(a.id) && <span className="live-status"><StatusBadge status={statusOf(a.id)} /></span>}
              <div className="live-row">{takesStories && <button className="btn btn-ghost" disabled={busy} onClick={() => edit((m) => I.placeStories(m, tools, page!.id, [...page!.articleIds, a.id], { style: newStyle }), `add “${a.title}” to page ${shown.pageNumber}`)}>Put on page {shown.pageNumber}</button>}<button className="btn btn-secondary" disabled={busy} onClick={() => findRoom(a.id)}><Search size={13} /> Find room</button></div>
            </li>)}</ul>}
          </section>
        </div>
        <aside className="live-inspector" aria-label="Choices" hidden={phone && !sheetOpen}>
          {phone && <button className="btn btn-ghost live-sheet-close" aria-label="Close" onClick={() => { setSheet(false); setFrameId(null); setFixing(null); setPreview(null); }}><X size={18} /></button>}
          <fieldset disabled={busy}>
            {panel === "add" ? <><div className="live-inspector-heading"><h2>Add stories</h2>{!phone && <button className="btn btn-ghost" aria-label="Close add stories" onClick={() => setPanel("variants")}><X size={15} /></button>}</div>{picker}</>
              : panel === "checks" ? <Checks problems={problems} onGo={(p, w) => { select(p.page.id, w.frame ?? null); setSheet(true); if (w.fix === "fit") { const f = p.frames.find((x) => x.id === w.frame); if (f?.articleId) setFixing({ pageId: p.page.id, articleId: f.articleId }); } }} unplaced={unplaced} unapproved={[...model.articles.values()].filter((a) => statusOf(a.id)).map((a) => ({ id: a.id, title: a.title, status: statusOf(a.id) }))} onRoom={findRoom} notes={model.notes ?? []} onAnyway={errors.length && !missing && !stale.length ? onCheck : undefined} />
              : roomStory ? <Room key={roomStory.id} story={roomStory} style={newStyle} room={modules.room} onClose={() => { setPanel("variants"); setSheet(false); setPreview(null); }} onGo={(id) => select(id)} {...{ model, tools, V, I, shown, frame: null, page: page!, protectedPage, sources, edit, apply, setPreview, draw, S, library, styleSpec: newStyle, fixing, setFixing, onSelect: (id: string | null) => setFrameId(id), textDrafts, setTextDrafts, onArticleText, onNotice, phone }} />
              : <Inspector key={page!.id} {...{ model, tools, V, I, shown, frame, page: page!, protectedPage, sources, edit, apply, setPreview, draw, S, library, styleSpec: newStyle, fixing, setFixing, onSelect: (id: string | null) => setFrameId(id), textDrafts, setTextDrafts, onArticleText, onNotice, phone }} />}
          </fieldset>
        </aside>
      </div>
    </div>
  );
}

function Checks({ problems, unplaced, unapproved, onRoom, notes, onGo, onAnyway }: { unplaced: LiveArticle[]; unapproved: { id: string; title: string; status: string }[]; onRoom: (id: string) => void; onAnyway?: () => void; problems: (LiveWarning & { page: LivePage })[]; notes: string[]; onGo: (page: LivePage, warning: LiveWarning) => void }) {
  const groups: [string, (w: LiveWarning) => boolean][] = [["To fix before printing", (w) => w.level === "error"], ["Decided by the final check", (w) => w.level === "check"], ["Still open", (w) => w.level === "todo"], ["Worth a look", (w) => w.level === "look"]];
  return <><h2>Checks</h2>{!problems.length && !unplaced.length && <p className="studio-muted">Nothing to fix. Make the PDF to run DesignCraft’s own checks.</p>}
    {groups.map(([title, test]) => { const list = problems.filter(test); return list.length > 0 && <section key={title}><h3>{title} ({list.length})</h3><ul className="live-checks">{list.map((w, i) => <li key={i}><button onClick={() => onGo(w.page, w)}><b>{w.page.pageNumber}</b><span>{w.text}</span></button></li>)}</ul></section>; })}
    {unplaced.length > 0 && <section><h3>Stories with no page ({unplaced.length})</h3><p className="studio-muted">They will not print. Find room for them, or hold them for the next issue.</p><ul className="live-checks">{unplaced.map((a) => <li key={a.id}><button onClick={() => onRoom(a.id)}><b>–</b><span>{a.title}</span></button></li>)}</ul></section>}
    {unapproved.length > 0 && <section><h3>Not approved yet ({unapproved.length})</h3><ul className="live-notes">{unapproved.map((a) => <li key={a.id}><Link to="/article/$articleId" params={{ articleId: a.id }}>{a.title}</Link> · {a.status}</li>)}</ul></section>}
    {onAnyway && <button className="btn btn-secondary live-more" onClick={onAnyway}>Try the PDF anyway</button>}
    {notes.length > 0 && <section><h3>From the last draft</h3><ul className="live-notes">{notes.map((n) => <li key={n}>{n}</li>)}</ul></section>}</>;
}

/** Everything that would get one more story into the issue, each tried on real pages. */
function Room({ story, room, style, onClose, onGo, ...p }: InspectorProps & { story: LiveArticle; room: any; style: object; onClose: () => void; onGo: (pageId: string) => void }) {
  const { model, tools, edit, onNotice } = p, items: VariantItem[] = useMemo(() => room.roomOptions(model, tools, story.id, { style }), [model, story.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const words = story.body.trim().split(/\s+/).filter(Boolean).length, more = room.pagesToAdd(model), title = story.title;
  return <>
    <div className="live-inspector-heading"><h2>Find room</h2><button className="btn btn-ghost" aria-label="Close find room" onClick={onClose}><X size={15} /></button></div>
    <p><strong>{title}</strong><br /><span className="studio-muted">{words} words · {story.photos.length} photo{story.photos.length === 1 ? "" : "s"}</span></p>
    {items.length > 0 && <Variants {...p} group={{ key: "room", title: "Pages it fits on", items }} open bare onGo={onGo} />}
    {!items.length && <p className="studio-muted">Every page is locked, booked, or not allowed for this story.</p>}
    <div className="live-row live-room-actions">
      <button type="button" className="btn btn-secondary" onClick={() => { edit((m) => room.addPages(m, tools, more), `add ${more} pages`); onNotice(`${more} open pages were added. The issue has ${model.pageBudget + more} pages.`); }}><Plus size={13} /> Add {more} pages</button>
      <button type="button" className="btn btn-secondary" onClick={() => { edit((m) => room.holdStory(m, tools, story.id), `hold “${title}” for another issue`); onNotice(`“${title}” is held back. Include it again from the Plan tab.`); }}>Hold for another issue</button>
    </div>
  </>;
}

type InspectorProps = {
  model: LiveModel; tools: LiveTools; V: any; I: any; S: any; library: ReturnType<typeof useSavedSections>; shown: LivePage; frame: LiveFrame | null; page: LivePage["page"]; protectedPage: boolean; sources: any[]; styleSpec: object;
  edit: (change: (m: LiveModel) => any, label: string, options?: { settle?: boolean; key?: string; at?: string }) => void; apply: (outcome: Outcome, label: string) => void; setPreview: (outcome: Outcome | null) => void;
  draw: Pick<PageViewProps, "art" | "numberFamily">; fixing: { pageId: string; articleId: string } | null; setFixing: (value: { pageId: string; articleId: string } | null) => void; onSelect: (id: string | null) => void;
  textDrafts: Record<string, string>; setTextDrafts: (update: (value: Record<string, string>) => Record<string, string>) => void; onArticleText: LivePagesProps["onArticleText"]; onNotice: (text: string) => void; phone: boolean;
};
function Inspector(p: InspectorProps) {
  const { model, tools, V, shown, frame, page, protectedPage, fixing } = p;
  const groups: VariantGroup[] = useMemo(() => {
    if (protectedPage) return [];
    if (fixing) return [{ key: "fit", title: "Ways to make it fit", note: "Tried on this story, best first", items: V.fitOptions(model, tools, fixing.pageId, fixing.articleId).map((i: VariantItem) => ({ ...i, label: `${i.group}: ${i.label}` })) }];
    return V.variantGroups(model, tools, page.id, frame);
  }, [model, tools, V, page.id, frame?.id, protectedPage, fixing]); // eslint-disable-line react-hooks/exhaustive-deps
  const [chip, setChip] = useState(""), selection = `${page.id}/${frame?.id ?? ""}/${fixing?.articleId ?? ""}`, parts = shown.frames.filter(selectable);
  useEffect(() => setChip(""), [selection]);
  if (p.phone) {
    const hasFields = !fixing && (!frame || frame.photo || frame.id === "cover-line" || ["headline", "body", "caption", "piece"].includes(frame.role) || frame.id.startsWith("quote-") || (page.template.kind === "cover" && Number.isInteger(frame.articleIndex)));
    const chips = [...groups.map((g) => ({ key: g.key, label: g.title })), ...(hasFields ? [{ key: "edit", label: !frame ? "Stories, ads and order" : frame.role === "photo" || frame.role === "caption" ? "Crop and caption" : "Edit the words" }] : []), ...(!frame && !fixing && parts.length ? [{ key: "parts", label: "Everything on this page" }] : [])];
    if (frame?.section && chips.at(-1)?.key === "edit") chips.unshift(chips.pop()!);
    const on = chips.some((c) => c.key === chip) ? chip : chips[0]?.key, group = groups.find((g) => g.key === on);
    return (
      <>
        <div className="live-inspector-heading"><h2>{fixing ? "Make it fit" : frame ? frameName(frame) : `Page ${page.pageNumber}`}</h2></div>
        {protectedPage && <p className="studio-muted">This page is kept as it is. Unlock it to change it.</p>}
        {chips.length > 1 && <div className="live-chips" role="group" aria-label="Kinds of choice">{chips.map((c) => <button key={c.key} aria-pressed={c.key === on} data-chip={c.key} onClick={() => setChip(c.key)}>{c.label}</button>)}</div>}
        {on === "edit" && (frame ? <Fields {...p} frame={frame} /> : <PagePanel {...p} />)}
        {on === "parts" && <Parts frames={parts} onSelect={p.onSelect} />}
        {group && <Variants key={`${selection}-${group.key}`} group={group} open bare {...p} />}
        {!chips.length && !protectedPage && <p className="studio-muted">This part comes from the issue’s details.</p>}
      </>
    );
  }
  return (
    <>
      <div className="live-inspector-heading"><h2>{fixing ? "Make it fit" : frame ? frameName(frame) : `Page ${page.pageNumber}`}</h2>{(frame || fixing) && <button className="btn btn-ghost" aria-label="Show the page’s choices" onClick={() => { p.setFixing(null); p.onSelect(null); }}><X size={15} /></button>}</div>
      {protectedPage && <p className="studio-muted">This page is kept as it is. Unlock it to change it.</p>}
      {!fixing && (frame ? <Fields {...p} frame={frame} /> : <PagePanel {...p} />)}
      {groups.map((group, i) => <Variants key={`${page.id}-${frame?.id ?? "page"}-${group.key}`} group={group} open={i < 2} {...p} />)}
      {!groups.length && !protectedPage && frame && <p className="studio-muted">This part comes from the issue’s details.</p>}
      {parts.length > 0 && !frame && !fixing && <details className="live-group"><summary>Everything on this page</summary><Parts frames={parts} onSelect={p.onSelect} /></details>}
    </>
  );
}

const Parts = ({ frames, onSelect }: { frames: LiveFrame[]; onSelect: (id: string) => void }) => <ul className="live-parts">{frames.map((f) => <li key={f.id}><button onClick={() => onSelect(f.id)}><b>{frameName(f)}</b> {(f.text ?? f.photo?.captionText ?? "").slice(0, 60)}</button></li>)}</ul>;

const FULL: Rect = [0, 0, 756, 792];
/** What a thumbnail shows: the whole page for layouts, the thing itself for smaller choices. */
function viewOf(group: string, shown: LivePage, frame: LiveFrame | null): Rect {
  if (!frame || /^(layout|library|run|fit|place|columns|quote$|room|cover-template|pages|row|remove|shape|swap|add-section|section-(place|move|page|order|split))/.test(group)) return FULL;
  const f = shown.frames.find((x) => x.id === frame.id) ?? frame, [x, y, r, b] = f.rect, headline = f.role === "headline";
  if (f.role === "byline") return [Math.max(0, x - 6), Math.max(0, y - 5), Math.min(756, x + 230), Math.min(792, y + 42)];
  if (f.role === "body") return [x - 8, y - 8, Math.min(r + 8, x + 260), Math.min(b, y + 150)];
  if (headline) return [Math.max(0, x - 10), Math.max(0, y - 14), Math.min(756, r + 10), Math.min(792, y + Math.max(110, b - y + 60))];
  if (f.role === "caption") return [Math.max(0, x - 8), Math.max(0, y - 60), Math.min(756, x + 250), Math.min(792, y + 60)];
  return [Math.max(0, x - 10), Math.max(0, y - 10), Math.min(756, r + 10), Math.min(792, b + 34)];
}

function Variants({ group, open, bare = false, model, tools, V, shown, page, frame, sources, apply, setPreview, draw, onSelect, onGo }: InspectorProps & { group: VariantGroup; open: boolean; bare?: boolean; onGo?: (pageId: string) => void }) {
  const [expanded, setExpanded] = useState(open), [limit, setLimit] = useState(12), hover = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const items = expanded ? group.items.slice(0, limit) : [], ranked = /^(layout|fit|section-place|room)/.test(group.key);
  const all = expanded && ranked ? group.items : items;
  const results = useOutcomes(all, (item) => V.tryVariant(model, tools, item, item.pageId ?? page.id, { sources, frameId: frame?.id ?? null }), model);
  const done = all.every((i) => results.has(i.key));
  let list = all, found = group.items.length;
  if (ranked && done) { const rank = (i: VariantItem) => { const o = results.get(i.key); return i.current ? -1 : !o || o.error ? 3 : o.ok ? (o.text === "Fits" ? 0 : 1) : 2; }; list = [...all].sort((a, b) => rank(a) - rank(b)); if (/^(fit|room)$/.test(group.key)) list = list.filter((i, k) => results.get(i.key)?.ok && list.findIndex((o) => o.label === i.label && results.get(o.key)?.text === results.get(i.key)?.text) === k); found = list.length; list = list.slice(0, limit); } else list = list.slice(0, limit);
  useEffect(() => () => clearTimeout(hover.current), []);
  // Ranked lists appear once every option has been tried, so nothing moves under the pointer.
  const waiting = ranked && expanded && !done;
  if (waiting) list = [];
  const attempt = (item: VariantItem): Outcome => V.tryVariant(model, tools, item, item.pageId ?? page.id, { sources, frameId: frame?.id ?? null });
  return (
    <details className="live-group" open={bare || expanded} onToggle={(e) => bare || setExpanded(e.currentTarget.open)} data-group={group.key}>
      <summary hidden={bare}>{group.title} <span>{group.items.length}</span></summary>
      {group.note && <p className="studio-muted">{group.note}</p>}
      {waiting && <p className="studio-muted" role="status">Trying {group.items.length} options… {results.size}</p>}
      {group.key === "fit" && done && !list.length && <p className="studio-muted">None of these is enough. Shorten the text, take a photo off, or run the story over another page.</p>}
      {group.key === "room" && done && !list.length && <p className="studio-muted">It fits on no page as the issue stands. Add pages, or hold it for another issue.</p>}
      <div className="live-variants">{list.map((item) => {
        const o = results.get(item.key), usable = !!o?.model && !item.current;
        return <button key={item.key} className={`live-variant${item.current ? " current" : ""}${o && !o.ok ? " over" : ""}`} data-variant={item.key} disabled={!!o?.error} aria-pressed={!!item.current} title={item.detail ?? item.label}
          onClick={() => { if (item.current) return; const done = o ?? attempt(item); apply(done, `${group.title.toLowerCase()}: ${item.label}`); if (item.adds && done.shown) { const added = done.shown.frames.filter((f) => f.section && selectable(f) && !shown.frames.some((x) => x.section && x.id === f.id)).at(-1); if (added) { onSelect(added.id); } } if (item.pageId && done.model) onGo?.(item.pageId); }} onPointerEnter={(e) => { if (e.pointerType === "mouse" && usable) { clearTimeout(hover.current); hover.current = setTimeout(() => setPreview(o!), 180); } }} onPointerLeave={() => { clearTimeout(hover.current); setPreview(null); }}>
          <span className="live-variant-picture">{o?.shown ? <PageView set={o.shown} {...draw} greek={viewOf(group.key, o.shown, frame) === FULL} imageWidth={240} view={viewOf(group.key, o.shown, frame)} label={item.label} /> : <i>{o?.error ? "Not possible" : "…"}</i>}{item.photo && <img src={`${item.photo.url}?w=240`} alt="" loading="lazy" />}</span>
          <strong><span>{item.current && <Check size={12} />}{item.label}</span></strong><small>{o?.error ?? o?.text ?? ""}</small>
        </button>; })}</div>
      {found > limit && !waiting && <button className="btn btn-secondary live-more" onClick={() => setLimit((n) => n + 24)}>Show more ({found - limit})</button>}
    </details>
  );
}

function Field({ label, value, placeholder, rows = 2, onChange, action }: { label: string; value: string; placeholder?: string; rows?: number; onChange: (value: string) => void; action?: ReactNode }) {
  return <label className="live-field">{label}<textarea rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />{action}</label>;
}

/** The words and exact values of the selected thing. Print wording stays with this issue. */
function Fields({ model, tools, V, I, S, library, page, frame, protectedPage, edit, textDrafts, setTextDrafts, onArticleText, onNotice, sources, phone }: InspectorProps & { frame: LiveFrame }) {
  const [saving, setSaving] = useState(false), disabled = protectedPage, cover = page.template.kind === "cover";
  const article: LiveArticle | undefined = cover ? undefined : model.articles.get(page.articleIds[frame.articleIndex ?? 0]), source = sources.find((s) => s.id === article?.id), placement = model.placements.find((p) => p.articleId === article?.id);
  if (frame.id === "cover-line") return <Field label="Cover line" value={model.cover.line ?? ""} onChange={(line) => edit((m) => V.setCover(m, { line }), "change the cover line", { key: "cover-line" })} />;
  const featured = cover && Number.isInteger(frame.articleIndex) ? model.articles.get(page.articleIds[frame.articleIndex!]) : undefined;
  if (featured && frame.role !== "photo") return <><Field label="Wording on the cover" value={model.cover.teasers?.[featured.id] ?? ""} placeholder={featured.title} onChange={(value) => edit((m) => { const { [featured.id]: _old, ...teasers } = m.cover.teasers ?? {}, text = value.replace(/\n/g, " ").slice(0, 200); return V.setCover(m, { teasers: text.trim() ? { ...teasers, [featured.id]: text } : teasers }); }, "change the cover wording", { key: "teaser" + featured.id })} action={<small>Leave it empty to print the headline. The page number follows the story.</small>} /></>;
  if (frame.role === "headline" && article) return <fieldset disabled={disabled}><Field label="Printed headline" value={placement?.printHeadline || article.title} onChange={(value) => edit((m) => V.editPlacement(m, article.id, { printHeadline: value.replace(/\n/g, " ") }), "change the headline", { key: "headline" + article.id, at: I.flowOf(model, article.id)[0] })} action={placement?.printHeadline ? <button type="button" className="btn btn-ghost" onClick={() => edit((m) => V.editPlacement(m, article.id, { printHeadline: undefined }), "use the article’s own title")}>Use the article’s title</button> : <small>Changes the printed headline only, not the article’s title.</small>} /></fieldset>;
  if (frame.role === "body" && article) {
    const changed = article.id in textDrafts;
    return <fieldset disabled={disabled || saving}><details className="live-group" data-group="text" open={phone || undefined}><summary>Edit the text</summary><Field label={`${article.title} (Markdown)`} rows={12} value={textDrafts[article.id] ?? source?.content ?? ""} onChange={(value) => setTextDrafts((d) => ({ ...d, [article.id]: value }))} />
      {changed && <div className="live-row"><button type="button" className="btn btn-primary" onClick={async () => { setSaving(true); if (await onArticleText(article.id, textDrafts[article.id])) setTextDrafts(({ [article.id]: _saved, ...rest }) => rest); setSaving(false); }}>{saving ? "Saving…" : "Save to the article"}</button><button type="button" className="btn btn-secondary" onClick={() => { setTextDrafts(({ [article.id]: _dropped, ...rest }) => rest); onNotice("Text changes discarded."); }}>Discard</button></div>}<p className="studio-muted">The page follows as you type. Saving changes the article itself.</p></details></fieldset>;
  }
  if ((frame.role === "photo" && frame.photo) || (frame.role === "caption" && article)) {
    const photo = frame.photo ?? article?.photos[frame.photoIndex ?? 0], owner = article ?? [...model.articles.values()].find((a) => a.photos.some((x) => x.id === photo?.id));
    if (!photo || !owner) return null;
    const choose = (fields: object, label: string) => edit((m) => {
      const list = I.choicesOf(m, owner.id);
      return V.editPlacement(m, owner.id, { imageChoices: list.map((c: any) => (c.attachmentId === photo.id ? { ...c, ...fields } : c)) });
    }, label, { key: label + photo.id });
    const look = (fields: object) => edit((m) => (cover ? V.setCover(m, fields) : V.setPhoto(m, page.id, frame.articleIndex ?? 0, frame.photoIndex, fields, frame.id)), "crop the photo", { settle: !cover, key: "crop" + frame.id });
    return <fieldset disabled={disabled}>
      {frame.role === "photo" && frame.size && <><p className="studio-muted">{frame.size.width} × {frame.size.height} pixels · prints at {frame.ppi} ppi{frame.soft ? " (soft)" : ""} · {Math.round((frame.crop ?? 0) * 100)}% cropped</p>
        <label className="live-field">Zoom {(frame.zoom ?? 1).toFixed(2)}×<input type="range" min={1} max={4} step={0.05} value={frame.zoom ?? 1} disabled={frame.fit === "contain"} onChange={(e) => look({ zoom: Number(e.target.value) })} /></label>
        <div className="live-row">{(["x", "y"] as const).map((axis) => <label className="live-field" key={axis}>{axis === "x" ? "Across" : "Up and down"}<input type="range" min={0} max={1} step={0.01} value={frame.focus?.[axis] ?? 0.5} disabled={frame.fit === "contain"} onChange={(e) => look({ focus: { x: 0.5, y: 0.5, ...frame.focus, [axis]: Number(e.target.value) } })} /></label>)}</div></>}
      {!cover && <><Field label="Printed caption" value={photo.rawCaption} onChange={(caption) => choose({ caption }, "change the caption")} /><Field label="Photo credit" rows={1} value={photo.rawCredit} placeholder="Name of the photographer" onChange={(credit) => choose({ credit: credit.replace(/\n/g, " ") }, "change the credit")} /></>}
    </fieldset>;
  }
  if (frame.section) return <SectionPanel key={page.id + frame.id} {...{ model, page, frame, disabled, S, V, I, edit, onNotice, library, phone, sizeOf: tools.sizeOf }} />;
  if (frame.role === "piece" && frame.structured) {
    const fields: Record<string, unknown> = frame.slot?.fields ?? {};
    return <fieldset disabled={disabled}>{Object.entries(fields).filter((entry): entry is [string, string] => typeof entry[1] === "string").map(([key, value]) => <Field key={key} label={({ body: "Text (Markdown)", president: "Name" } as Record<string, string>)[key] ?? key[0].toUpperCase() + key.slice(1)} rows={key === "body" ? 12 : key === "answer" ? 5 : 2} value={value} onChange={(next) => edit((m) => I.setFeature(m, page.id, frame.id, { [key]: next }), "edit the feature", { settle: false, key: "piece" + frame.id })} />)}</fieldset>;
  }
  if (frame.id.startsWith("quote-") && page.template.composer) {
    const [, n, at] = frame.id.split("-").map(Number), story = n - 1;
    return <fieldset disabled={disabled}><Field label="Pull quote" rows={4} value={frame.text ?? ""} onChange={(text) => edit((m) => V.setBlocks(m, page.id, story, m.pages.find((x) => x.id === page.id)!.template.composer.stories[story].blocks.map((b: any, i: number) => (i === at - 1 ? { ...b, text } : b))), "change the pull quote", { key: "quote" + frame.id })} action={<small>Quote the story exactly.</small>} /></fieldset>;
  }
  return null;
}

function PagePanel({ model, tools, I, page, protectedPage, edit, styleSpec, onNotice, phone }: InspectorProps) {
  const cover = page.template.kind === "cover", locked = model.locked.includes(page.id), booked: IssueStudioReservation[] = model.reservations.filter((r) => r.pageNumber === page.pageNumber);
  const [story, setStory] = useState(""), [shape, setShape] = useState("quarter"), stories = [...model.articles.values()].filter((a) => !page.articleIds.includes(a.id));
  const place = (ids: string[], label: string) => edit((m) => I.placeStories(m, tools, page.id, ids, { style: styleSpec }), label);
  const book = (reservations: any[], label: string) => edit((m) => { const next = { ...m, reservations }, empty = !page.articleIds.length && !cover; return empty ? { ...next, pages: next.pages.map((p) => (p.id === page.id ? I.openPage(next, tools, p.id, p.pageNumber, p) : p)) } : next; }, label);
  const swaps = model.pages.filter((p) => p.id !== page.id && p.template.kind !== "cover");
  return <>
    {page.articleIds.map((id) => { const a = model.articles.get(id), run = I.flowOf(model, id); return <div className="live-story" key={id}><div><strong>{a?.title ?? "Story left the issue"}</strong><small>{a?.author}{!cover && run.length > 1 ? ` · page ${run.indexOf(page.id) + 1} of ${run.length}` : ""}</small></div>{!cover && <button className="btn btn-ghost" disabled={protectedPage} aria-label={`Take “${a?.title}” off this page`} onClick={() => place(page.articleIds.filter((x) => x !== id), `take “${a?.title}” off page ${page.pageNumber}`)}><X size={14} /></button>}</div>; })}
    {!cover && !protectedPage && <details className="live-group" data-group="page" open={phone || undefined}><summary>Stories, ads and order</summary>
      <div className="live-row"><label>Add a story<Combobox value={story} onChange={setStory} placeholder="Choose a story…" options={stories.map((a) => ({ value: a.id, label: `${a.title}${I.flowOf(model, a.id).length ? ` (page ${I.flowOf(model, a.id).map((id: string) => model.pages.find((p) => p.id === id)?.pageNumber).join(", ")})` : " (not placed)"}` }))} /></label><button className="btn btn-secondary" disabled={!story} onClick={() => { place([...page.articleIds, story], `add a story to page ${page.pageNumber}`); setStory(""); }}>Add</button>{page.articleIds.length > 0 && <button className="btn btn-secondary" disabled={!story} onClick={() => { place([story], `replace the story on page ${page.pageNumber}`); setStory(""); }}>Replace</button>}</div>
      <div className="live-row"><label>Reserve space<Combobox value={shape} onChange={setShape} options={AD_SHAPES.map((s) => ({ value: s.key, label: s.label }))} /></label><button className="btn btn-secondary" onClick={() => { const s = AD_SHAPES.find((x) => x.key === shape)!; if (booked.some((r) => overlaps(s.rect, r.rect))) { onNotice(`That space overlaps one already reserved on page ${page.pageNumber}. Choose another shape.`); return; } book([...model.reservations, { id: `reservation-${crypto.randomUUID()}`, pageNumber: page.pageNumber, rect: [...s.rect], kind: "booked-ad", artworkStatus: "pending", locked: false }], `reserve space on page ${page.pageNumber}`); }}>Reserve</button></div>
      {booked.map((r) => <div className="live-story" key={r.id}><div><strong>{r.name || (r.kind === "booked-ad" ? "Booked advertisement" : "Reserved space")}</strong><small>{r.artworkPath ? "Artwork received" : "Awaiting artwork"} · {Math.round(r.rect[2])} × {Math.round(r.rect[3])} pt</small></div><button className="btn btn-ghost" disabled={r.locked} aria-label="Remove this booking" onClick={() => book(model.reservations.filter((x) => x.id !== r.id), `remove a booking from page ${page.pageNumber}`)}><X size={14} /></button></div>)}
      <div className="live-row"><label>Exchange with<Combobox value="" placeholder="Another page…" onChange={(n) => n && edit((m) => I.movePage(m, tools, page.id, Number(n)), `exchange pages ${page.pageNumber} and ${n}`)} options={swaps.map((p) => ({ value: String(p.pageNumber), label: `Page ${p.pageNumber}: ${p.articleIds.map((id) => model.articles.get(id)?.title).join(", ") || p.template.name}` }))} /></label>
        <button className="btn btn-secondary" aria-label="Move this page earlier" disabled={page.pageNumber <= 2} onClick={() => edit((m) => I.movePage(m, tools, page.id, page.pageNumber - 1), "move a page earlier")}><ArrowLeft size={14} /></button><button className="btn btn-secondary" aria-label="Move this page later" disabled={page.pageNumber >= model.pages.length} onClick={() => edit((m) => I.movePage(m, tools, page.id, page.pageNumber + 1), "move a page later")}><ArrowRight size={14} /></button></div>
    </details>}
    {cover && <p className="studio-muted"><Link to="/publications/issues/$issueId/studio" params={{ issueId: model.info.id }} search={{ panel: "cover" }}>Open the cover form</Link> for dates, artwork files and wording.</p>}
    <label className="studio-check"><input type="checkbox" checked={locked} onChange={(e) => { const on = e.target.checked; edit((m) => ({ ...m, locked: on ? [...m.locked, page.id] : m.locked.filter((id) => id !== page.id) }), on ? `lock page ${page.pageNumber}` : `unlock page ${page.pageNumber}`, { settle: false }); }} /> Keep this page as it is</label>
  </>;
}
