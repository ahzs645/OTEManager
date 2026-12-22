import { useDeferredValue, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ArrowLeft, ExternalLink, LockKeyhole, Plus, Search, X } from "lucide-react";
import { Link } from "@tanstack/react-router";
import { Combobox } from "~/components/Combobox";
import { StatusBadge } from "~/components/Layout";
import type { IssueStudioView } from "~/lib/issue-studio";
import type { IssueStudioReservation, IssueStudioState } from "../../../shared/issue-studio";
import { moveIssueAd, suggestAdPages } from "../../../shared/issue-studio-ad-placement";
import { hasPassedApproval } from "../../../shared/model";
import { AD_SHAPES, overlaps } from "./ad-shapes";
import { PageView } from "./PageView";
import { StoryPicker, count, wordsIn, type FoundStory } from "./StoryPicker";
import { fileUrl, makeTools, useLiveModules, usePhotoSizes, type LivePage } from "./live-tools";
import "./plan.css";

/** What the right-hand panel shows. */
export type PlanSelection = { kind: "add" } | { kind: "story"; id: string } | { kind: "page"; number: number };
type Placement = IssueStudioState["placements"][number];
type Source = IssueStudioView["articles"][number];
type ImageChoice = { attachmentId: string; caption?: string; credit?: string; crop?: { x: number; y: number } };
type SavedPage = { id: string; pageNumber?: number; open?: boolean; articleIds?: string[]; template?: { kind?: string; name?: string } };
type Change = (update: (value: IssueStudioState) => IssueStudioState) => void;

/** A page of text with its photos holds about this many words at the house size. */
const WORDS_PER_PAGE = 800;
const HOUSE_STYLES = [{ value: "ote-2025", label: "OTE 2025–26" }, { value: "ote-2024", label: "OTE 2024–25" }, { value: "classic", label: "Classic" }];
const isPhoto = (a: { attachmentType: string }) => ["photo", "graphic"].includes(a.attachmentType);
const savedPages = (state: IssueStudioState) => (Array.isArray(state.plannerState?.savedPages) ? (state.plannerState.savedPages as SavedPage[]) : []).map((p, i) => ({ ...p, pageNumber: p.pageNumber ?? i + 1 }));
const ranges = (numbers: number[]) => numbers.reduce<number[][]>((all, n) => { const last = all.at(-1); if (last && last.at(-1) === n - 1) last.push(n); else all.push([n]); return all; }, []).map((r) => (r.length > 1 ? `${r[0]}–${r.at(-1)}` : `${r[0]}`)).join(", ");

/** The pages as they would print now. Null until the drawing tools are ready, or if they cannot start. */
function useDrawnPages(view: IssueStudioView, current: IssueStudioState) {
  const state = useDeferredValue(current), { modules } = useLiveModules();
  const files = useMemo(() => view.articles.flatMap((a) => a.attachments.filter(isPhoto).map((x) => ({ id: x.id, path: x.filePath }))), [view.articles]);
  const { ready, sizeById } = usePhotoSizes(files);
  const pages = useMemo(() => {
    if (!modules || !ready) return null;
    try {
      const tools = makeTools(modules, sizeById), date = view.issue.releaseDate ? new Date(view.issue.releaseDate) : null;
      const info = { id: view.issue.id, title: view.issue.title ?? "", number: view.issue.issueNumber, ...(date ? { date: date.toISOString().slice(0, 10), year: date.getUTCFullYear() } : {}) };
      const model = modules.issue.openIssue({ state, sources: view.articles, info, tools }), { lost, bare } = modules.room.brokenPages(model);
      return new Map<number, LivePage>(modules.issue.layoutIssue(lost.length + bare.length ? modules.room.mendPages(model, tools).model : model, tools).map((p: LivePage) => [p.pageNumber, p]));
    } catch { return null; }
  }, [modules, ready, sizeById, view.articles, view.issue, state.plannerState, state.placements, state.reservations, state.pages, state.houseStyle]); // eslint-disable-line react-hooks/exhaustive-deps
  return { pages, draw: modules && { art: modules.art, numberFamily: (family: string, face: string) => modules.type.faceOf(family, face) } };
}

export type PlanViewProps = {
  view: IssueStudioView; state: IssueStudioState; busy: boolean; onChange: Change; onNotice: (text: string) => void;
  selection: PlanSelection; onSelect: (selection: PlanSelection) => void; added: string | null;
  onPlacement: (articleId: string, fields: Partial<Placement>) => void; onRuleError: (text: string) => void;
  onAdd: (story: FoundStory) => Promise<boolean>; onTakeOut: (story: Source) => Promise<boolean>;
  onArtwork: (reservationId: string, file?: File) => void;
  /** Opens the Pages tab on a page, or on Find room for a story. */
  onOpen: (focus: { page?: number; room?: string }) => void;
};

export function PlanView(props: PlanViewProps) {
  const { view, state, busy, onChange, selection, onSelect, added, onAdd, onOpen } = props;
  const [filter, setFilter] = useState("all"), [find, setFind] = useState("");
  // Phones show one of the three panes at a time.
  const [pane, setPane] = useState<"stories" | "map" | "detail">("stories"), [from, setFrom] = useState<"stories" | "map">("stories"), first = useRef(true);
  useEffect(() => { if (first.current) { first.current = false; if (selection.kind === "add") return; } setPane("detail"); if (selection.kind === "page") setFrom("map"); }, [selection]);
  const show = (next: PlanSelection, origin: "stories" | "map") => { setFrom(origin); onSelect(next); };

  const saved = useMemo(() => savedPages(state), [state]), laidOut = saved.length > 0, open = saved.filter((p) => p.open);
  const numberOf = new Map(state.pages.map((p) => [p.id, p.pageNumber]));
  const stories = view.articles.map((article) => {
    const placement = state.placements.find((p) => p.articleId === article.id), pages = (placement?.pageIds ?? []).map((id) => numberOf.get(id)).filter((n): n is number => !!n).sort((a, b) => a - b), held = placement?.included === false;
    return { article, placement, pages, held, homeless: laidOut && !held && !pages.length, approved: hasPassedApproval(article.internalStatus), words: wordsIn(article.content), where: held ? "Held" : pages.length ? `Page ${ranges(pages)}` : laidOut ? "No page" : "" };
  }).sort((a, b) => Number(a.held) - Number(b.held) || (a.pages[0] ?? 0) - (b.pages[0] ?? 0));
  const printing = stories.filter((s) => !s.held), words = printing.reduce((n, s) => n + s.words, 0), approved = printing.filter((s) => s.approved).length;
  const filters = [
    { key: "all", label: "All", test: () => true }, { key: "homeless", label: "No page", test: (s: (typeof stories)[number]) => s.homeless },
    { key: "unapproved", label: "Not approved", test: (s: (typeof stories)[number]) => !s.held && !s.approved }, { key: "stale", label: "Changed", test: (s: (typeof stories)[number]) => !!s.placement?.stale },
    { key: "held", label: "Held", test: (s: (typeof stories)[number]) => s.held },
  ].map((f) => ({ ...f, n: stories.filter(f.test).length })).filter((f) => f.n || f.key === "all");
  const active = filters.find((f) => f.key === filter) ?? filters[0], terms = find.trim().toLowerCase().split(/\s+/);
  const listed = stories.filter((s) => active.test(s) && terms.every((t) => `${s.article.title} ${s.article.displayAuthor}`.toLowerCase().includes(t)));
  const pendingAds = state.reservations.filter((r) => r.kind === "booked-ad" && (r.artworkStatus !== "ready" || !r.artworkPath));
  const whereIs = (id: string) => stories.find((s) => s.article.id === id)?.where || "waiting for the first draft";
  const go = (key: string) => { setFilter(key); setFind(""); setPane("stories"); };

  // A story that was just added comes into view.
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => { if (added) list.current?.querySelector(`[data-article="${CSS.escape(added)}"]`)?.scrollIntoView({ block: "nearest" }); }, [added, view]);

  const drawn = useDrawnPages(view, state), chosen = selection.kind === "story" ? stories.find((s) => s.article.id === selection.id) : undefined;
  const lit = selection.kind === "page" ? [selection.number] : chosen?.pages ?? [], filled = saved.length - open.length;

  return <>
    <div className="plan-facts" aria-label="The issue at a glance">
      <Fact value={laidOut ? `${filled} of ${state.pageBudget}` : state.pageBudget} label={laidOut ? "pages filled" : state.pageBudget === 1 ? "page to fill" : "pages to fill"} share={laidOut ? filled / state.pageBudget : undefined}>
        {open.length > 0 && <button onClick={() => { setPane("map"); show({ kind: "page", number: open[0].pageNumber }, "map"); }}>{open.length} open</button>}</Fact>
      <Fact value={`${approved} of ${printing.length}`} label="stories approved" share={printing.length ? approved / printing.length : undefined}>
        {filters.filter((f) => ["homeless", "stale"].includes(f.key)).map((f) => <button key={f.key} onClick={() => go(f.key)}>{f.n} {f.key === "homeless" ? "with no page" : "changed"}</button>)}</Fact>
      <Fact value={words.toLocaleString("en-CA")} label={`words, about ${count(Math.max(words ? 1 : 0, Math.round(words / WORDS_PER_PAGE)), "page")}`} />
      <Fact value={state.reservations.length} label={state.reservations.length === 1 ? "space reserved" : "spaces reserved"}>
        {pendingAds.length > 0 && <button onClick={() => show({ kind: "page", number: pendingAds[0].pageNumber }, "map")}>{pendingAds.length} without artwork</button>}</Fact>
    </div>
    <div className="studio-plan-views" role="group" aria-label="Part of the plan">
      <button aria-pressed={pane === "stories" || (pane === "detail" && from === "stories")} onClick={() => setPane("stories")}>Stories</button>
      <button aria-pressed={pane === "map" || (pane === "detail" && from === "map")} onClick={() => setPane("map")}>Issue map</button>
    </div>
    <fieldset className="plan-grid" disabled={busy} data-view={pane}>
      <section className="plan-pane plan-stories" aria-labelledby="plan-stories">
        <header>
          <div className="plan-heading"><h2 id="plan-stories">Stories <span>{stories.length}</span></h2><button className="btn btn-primary" onClick={() => { show({ kind: "add" }, "stories"); setPane("detail"); }}><Plus size={14} /> Add stories</button></div>
          {stories.length > 6 && <div className="studio-find"><Search size={15} aria-hidden="true" /><input type="search" aria-label="Find a story in this issue" placeholder="Find in this issue" value={find} onChange={(e) => setFind(e.target.value)} /></div>}
          {filters.length > 1 && <div className="plan-filters" role="group" aria-label="Show">{filters.map((f) => <button key={f.key} aria-pressed={f === active} onClick={() => setFilter(f.key)}>{f.label} <span>{f.n}</span></button>)}</div>}
        </header>
        <div className="plan-list" ref={list}>
          {listed.map(({ article, placement, held, homeless, words, where }) => <button key={article.id} className={`studio-article${chosen?.article.id === article.id ? " selected" : ""}${added === article.id ? " added" : ""}${held ? " held" : ""}`} data-article={article.id} data-stale={placement?.stale || undefined} aria-pressed={chosen?.article.id === article.id} onClick={() => show({ kind: "story", id: article.id }, "stories")}>
            <strong>{article.title}</strong>
            <span className={`plan-where${homeless ? " bad" : ""}`}>{placement?.locked && <LockKeyhole size={11} aria-label="Kept in place" />}{where}</span>
            <small>{article.displayAuthor} · {count(words, "word")}</small>
            <span className="plan-tags">{placement?.stale && <span className="badge badge-warning">Changed</span>}<StatusBadge status={article.internalStatus} /></span>
          </button>)}
          {!stories.length && <p className="studio-empty">No stories yet. Set the number of pages and reserve ads now, and add stories whenever they are ready.</p>}
          {stories.length > 0 && !listed.length && <p className="studio-empty">Nothing here matches.</p>}
        </div>
      </section>

      <section className="plan-pane plan-map" aria-labelledby="plan-map">
        <header className="plan-heading"><h2 id="plan-map">Issue map</h2>
          <label>Pages <input className="studio-number" aria-label="Page budget" type="number" min={1} max={128} value={state.pageBudget} onChange={(e) => { const value = Number(e.target.value); if (Number.isInteger(value) && value > 0 && value <= 128) onChange((s) => ({ ...s, pageBudget: value })); }} /></label>
          <label>Style <Combobox aria-label="House style" value={state.houseStyle} onChange={(houseStyle) => onChange((s) => ({ ...s, houseStyle }))} options={HOUSE_STYLES} /></label>
        </header>
        <PageMap {...{ state, saved, drawn, lit, view }} onPick={(number) => show({ kind: "page", number }, "map")} />
      </section>

      <aside className="plan-pane plan-detail" aria-label="Details">
        <button className="btn btn-ghost studio-plan-back" onClick={() => setPane(from)}><ArrowLeft size={15} /> {from === "map" ? "Issue map" : "All stories"}</button>
        {selection.kind === "page" ? <PageDetail key={`page-${selection.number}`} {...props} number={selection.number} saved={saved.find((p) => p.pageNumber === selection.number)} whereIs={whereIs} onStory={(id) => show({ kind: "story", id }, from)} onMoved={(number) => onSelect({ kind: "page", number })} onClose={() => onSelect({ kind: "add" })} />
          : chosen?.placement ? <StoryDetail key={chosen.article.id} {...props} article={chosen.article} placement={chosen.placement} pages={chosen.pages} words={chosen.words} homeless={chosen.homeless} onClose={() => onSelect({ kind: "add" })} />
          : <><div className="plan-heading"><h2>Add stories</h2></div><StoryPicker {...{ view, busy, onAdd, whereIs }} onShow={(id) => show({ kind: "story", id }, "stories")} /></>}
      </aside>
    </fieldset>
  </>;
}

function Fact({ value, label, share, children }: { value: ReactNode; label: string; share?: number; children?: ReactNode }) {
  return <div><p><strong>{value}</strong> <span>{label}</span></p>{share !== undefined && <i className="plan-bar" style={{ "--share": Math.min(1, share) } as CSSProperties} />}<div className="plan-links">{children}</div></div>;
}

/** The issue as it opens in the hand: the cover alone, then facing pages. */
function PageMap({ state, saved, drawn, lit, view, onPick }: { state: IssueStudioState; saved: (SavedPage & { pageNumber: number })[]; drawn: ReturnType<typeof useDrawnPages>; lit: number[]; view: IssueStudioView; onPick: (number: number) => void }) {
  const total = Math.max(state.pageBudget, saved.length), spreads: (number | null)[][] = [[null, 1]];
  for (let n = 2; n <= total; n += 2) spreads.push([n, n < total ? n + 1 : null]);
  const label = (n: number) => {
    const page = saved.find((p) => p.pageNumber === n);
    if (!page) return "Not laid out";
    if (page.open) return "Open page";
    if (page.template?.kind === "cover") return "Front cover";
    return (page.articleIds ?? []).map((id) => view.articles.find((a) => a.id === id)?.title ?? "A story that left").join(" · ") || page.template?.name || "Laid out";
  };
  return <div className="plan-spreads">{spreads.map((spread, i) => <div className="plan-spread" key={i}>{spread.map((n, side) => {
    if (n === null) return <span key={side} />;
    const set = drawn.pages?.get(n), page = saved.find((p) => p.pageNumber === n), ads = state.reservations.filter((r) => r.pageNumber === n), locked = state.pages.find((p) => p.pageNumber === n)?.locked;
    return <button key={n} className={`plan-page${lit.includes(n) ? " selected" : ""}${!page || page.open ? " open" : ""}`} aria-pressed={lit.includes(n)} aria-label={`Page ${n}: ${label(n)}`} title={label(n)} onClick={() => onPick(n)}>
      <span className="plan-sheet">{set && !page?.open && drawn.draw ? <PageView set={set} {...drawn.draw} greek imageWidth={240} /> : !ads.length && <em>{page?.open ? "Open" : page ? "" : "–"}</em>}{ads.filter((r) => page?.open || !set?.page.template.slots.some((s: { id: string }) => s.id === `studio-reservation-${r.id}`)).map((r) => <i key={r.id} style={{ left: `${r.rect[0] / 7.56}%`, top: `${r.rect[1] / 7.92}%`, width: `${r.rect[2] / 7.56}%`, height: `${r.rect[3] / 7.92}%` }}>Ad</i>)}</span>
      <span className="plan-caption"><b>{n}</b>{locked && <LockKeyhole size={10} aria-label="Kept as it is" />}<span>{ads.length && (!page || page.open) ? count(ads.length, "ad") : label(n)}</span></span>
    </button>;
  })}</div>)}</div>;
}

function Confirm({ label, question, action, disabled, onConfirm }: { label: string; question: string; action: string; disabled?: boolean; onConfirm: () => void }) {
  const [asking, setAsking] = useState(false);
  if (!asking) return <button type="button" className="btn btn-ghost plan-remove" disabled={disabled} onClick={() => setAsking(true)}>{label}</button>;
  return <div className="studio-confirm" role="group" aria-label={label}><p>{question}</p><button type="button" className="btn btn-primary" autoFocus onClick={() => { setAsking(false); onConfirm(); }}>{action}</button><button type="button" className="btn btn-ghost" onClick={() => setAsking(false)}>Cancel</button></div>;
}

function StoryDetail({ article, placement, pages, words, homeless, state, onPlacement, onRuleError, onTakeOut, onOpen, onClose }: PlanViewProps & { article: Source; placement: Placement; pages: number[]; words: number; homeless: boolean; onClose: () => void }) {
  const locked = !!placement.locked, pageLocked = placement.pageIds.some((id) => state.pages.find((p) => p.id === id)?.locked), held = placement.included === false;
  const images = article.attachments.filter(isPhoto), choices: ImageChoice[] = Array.isArray(placement.imageChoices) ? (placement.imageChoices as ImageChoice[]) : images.filter((i) => i.includeInExport !== false).map((i) => ({ attachmentId: i.id, caption: i.caption ?? "" }));
  const setChoices = (next: ImageChoice[]) => onPlacement(article.id, { imageChoices: next }), setChoice = (id: string, fields: Partial<ImageChoice>) => setChoices(choices.map((c) => (c.attachmentId === id ? { ...c, ...fields } : c)));
  const allowed = Array.isArray(placement.allowedPages) ? placement.allowedPages : [], [rule, setRule] = useState(allowed.join(", ")), [wrong, setWrong] = useState("");
  useEffect(() => () => onRuleError(""), []); // eslint-disable-line react-hooks/exhaustive-deps
  const setPages = (text: string) => {
    setRule(text);
    const numbers = text.trim() ? text.split(",").map((v) => Number(v.trim())) : [], bad = numbers.some((n) => !Number.isInteger(n) || n < 1 || n > state.pageBudget) || new Set(numbers).size !== numbers.length ? `Use different page numbers from 1 to ${state.pageBudget}.` : "";
    setWrong(bad); onRuleError(bad);
    if (!bad) onPlacement(article.id, { allowedPages: numbers });
  };
  return <>
    <div className="plan-heading"><h2>{article.title}</h2><button className="btn btn-ghost" aria-label="Close this story" onClick={onClose}><X size={15} /></button></div>
    <p className="plan-byline">{article.displayAuthor} · {count(words, "word")} <StatusBadge status={article.internalStatus} /></p>
    <div className="plan-actions">
      {homeless ? <button className="btn btn-primary" onClick={() => onOpen({ room: article.id })}><Search size={14} /> Find room</button> : pages.length > 0 && <button className="btn btn-secondary" onClick={() => onOpen({ page: pages[0] })}>Open page {ranges(pages)}</button>}
      <Link className="btn btn-secondary" to="/article/$articleId" params={{ articleId: article.id }}><ExternalLink size={14} /> {hasPassedApproval(article.internalStatus) ? "Open the story" : "Review the story"}</Link>
    </div>
    {placement.stale && <div className="studio-stale">This story changed after it was placed. <button className="btn btn-secondary" disabled={locked} onClick={() => onPlacement(article.id, { sourceRevision: placement.currentSourceRevision, stale: false })}>Use the current text</button></div>}
    <label className="plan-switch"><input type="checkbox" checked={!held} disabled={locked || pageLocked} onChange={(e) => onPlacement(article.id, { included: e.target.checked })} /><span><b>Print in this issue</b>{held ? "Held back. It stays with the issue and takes no page." : "Untick to hold it back without moving it."}</span></label>
    <label className="plan-switch"><input type="checkbox" checked={locked} onChange={(e) => onPlacement(article.id, { locked: e.target.checked })} /><span><b>Keep it where it is</b>A new draft leaves it alone.</span></label>

    <h3>Photos <span>{images.length ? `${choices.filter((c) => images.some((i) => i.id === c.attachmentId)).length} of ${images.length} printed` : ""}</span></h3>
    {images.map((image) => { const choice = choices.find((c) => c.attachmentId === image.id);
      return <div className="studio-image" key={image.id}>
        <label className="plan-photo"><input type="checkbox" disabled={locked} checked={!!choice} onChange={(e) => setChoices(e.target.checked ? [...choices, { attachmentId: image.id, caption: image.caption || "" }] : choices.filter((c) => c.attachmentId !== image.id))} /><img src={fileUrl(image.filePath, 240)} alt="" loading="lazy" /><span>{image.originalFileName}</span></label>
        {choice && <details><summary>Caption and credit</summary>
          <label className="live-field">Printed caption<textarea rows={2} disabled={locked} value={choice.caption ?? image.caption ?? ""} onChange={(e) => setChoice(image.id, { caption: e.target.value })} /></label>
          <label className="live-field">Credit<input type="text" disabled={locked} placeholder="Name of the photographer" value={choice.credit ?? ""} onChange={(e) => setChoice(image.id, { credit: e.target.value })} /></label></details>}
      </div>; })}
    {!images.length && <p className="studio-muted">This story has no photos.</p>}

    <details className="plan-more"><summary>Rules for the draft</summary>
      <label className="live-field">Priority<Combobox disabled={locked} value={String(placement.priority ?? 0)} onChange={(p) => onPlacement(article.id, { priority: Number(p) })} options={[{ value: "-1", label: "Low" }, { value: "0", label: "Normal" }, { value: "1", label: "High" }]} /></label>
      <label className="live-field">Pages it may go on<input type="text" disabled={locked} placeholder="Any page, or 2, 3, 4" value={rule} aria-invalid={!!wrong} onChange={(e) => setPages(e.target.value)} /></label>
      {wrong && <p className="studio-stale" role="alert">{wrong}</p>}
    </details>
    <Confirm label="Take out of this issue" action="Take it out" disabled={locked || pageLocked} question={pages.length ? `It leaves page ${ranges(pages)} and goes back to having no issue.` : "It goes back to having no issue."} onConfirm={() => void onTakeOut(article)} />
  </>;
}

function PageDetail({ number, saved, state, view, onChange, onNotice, onArtwork, onOpen, onStory, onMoved, onClose, whereIs }: PlanViewProps & { number: number; saved?: SavedPage; onStory: (id: string) => void; onMoved: (number: number) => void; onClose: () => void; whereIs: (id: string) => string }) {
  const page = state.pages.find((p) => p.pageNumber === number), reserved = state.reservations.filter((r) => r.pageNumber === number), [shape, setShape] = useState("quarter"), [kind, setKind] = useState<IssueStudioReservation["kind"]>("booked-ad");
  const reserve = () => {
    const { rect } = AD_SHAPES.find((s) => s.key === shape)!;
    if (reserved.some((r) => overlaps(rect, r.rect))) { onNotice(`That space overlaps one already reserved on page ${number}. Choose another shape.`); return; }
    onChange((s) => ({ ...s, reservations: [...s.reservations, { id: `reservation-${crypto.randomUUID()}`, pageNumber: number, rect: [...rect], kind, artworkStatus: "pending", locked: kind === "booked-ad" }] }));
  };
  return <>
    <div className="plan-heading"><h2>Page {number}</h2><button className="btn btn-ghost" aria-label="Close this page" onClick={onClose}><X size={15} /></button></div>
    <p className="plan-byline">{!saved ? "Not laid out yet" : saved.open ? "Open, with nothing on it" : saved.template?.kind === "cover" ? "Front cover" : saved.template?.name}</p>
    <div className="plan-actions"><button className="btn btn-secondary" onClick={() => onOpen({ page: number })}>{saved?.open ? "Fill this page" : saved ? "Open this page" : "Go to Pages"}</button></div>
    {(saved?.articleIds?.length ?? 0) > 0 && <><h3>{saved!.template?.kind === "cover" ? "Featured on the cover" : "On this page"}</h3><ul className="plan-on">{saved!.articleIds!.map((id) => { const a = view.articles.find((x) => x.id === id); return <li key={id}><button disabled={!a} onClick={() => onStory(id)}><strong>{a?.title ?? "A story that left"}</strong><small>{a ? `${a.displayAuthor} · ${saved!.template?.kind === "cover" ? whereIs(id) : count(wordsIn(a.content), "word")}` : ""}</small></button></li>; })}</ul></>}
    {page && <label className="plan-switch"><input type="checkbox" checked={!!page.locked} onChange={(e) => { const locked = e.target.checked; onChange((s) => ({ ...s, pages: s.pages.map((p) => (p.id === page.id ? { ...p, locked } : p)) })); }} /><span><b>Keep this page as it is</b>A new draft leaves it alone.</span></label>}

    <h3>Reserved space</h3>
    {reserved.map((r) => <Reservation key={r.id} {...{ reservation: r, state, view, onChange, onNotice, onArtwork, onMoved }} />)}
    <div className="plan-reserve">
      <label className="live-field">For<Combobox value={kind} onChange={(v) => setKind(v as typeof kind)} options={[{ value: "booked-ad", label: "Booked ad" }, { value: "editorial", label: "Fixed feature" }]} /></label>
      <label className="live-field">Space<Combobox value={shape} onChange={setShape} options={AD_SHAPES.map((s) => ({ value: s.key, label: s.label }))} /></label>
      <button className="btn btn-secondary" onClick={reserve}><Plus size={14} /> Reserve</button>
    </div>
    {!reserved.length && <p className="studio-muted">Reserve space before the artwork arrives. A booked ad stops the final release until its artwork is in.</p>}
  </>;
}

function Reservation({ reservation: r, state, view, onChange, onNotice, onArtwork, onMoved }: { reservation: IssueStudioReservation; state: IssueStudioState; view: IssueStudioView; onChange: Change; onNotice: (text: string) => void; onArtwork: PlanViewProps["onArtwork"]; onMoved: (number: number) => void }) {
  const set = (fields: Partial<IssueStudioReservation>) => onChange((s) => ({ ...s, reservations: s.reservations.map((x) => (x.id === r.id ? { ...x, ...fields } : x)) }));
  const wasLocked = view.state.reservations.find((x) => x.id === r.id)?.locked, choices = r.locked || wasLocked ? [] : suggestAdPages(state, r), kind = r.kind === "booked-ad" ? "Booked ad" : r.kind === "house-ad" ? "House ad" : "Fixed feature";
  return <div className="studio-reservation">
    <div className="plan-heading"><div><strong>{r.name || kind}</strong><small>{Math.round(r.rect[2])} × {Math.round(r.rect[3])} pt · {r.artworkPath ? <a href={fileUrl(r.artworkPath)} target="_blank" rel="noreferrer">See the artwork</a> : "No artwork yet"}</small></div>
      <button className="btn btn-ghost" aria-label="Remove reservation" disabled={r.locked} title={r.locked ? "Untick “Keep position” first" : undefined} onClick={() => onChange((s) => ({ ...s, reservations: s.reservations.filter((x) => x.id !== r.id) }))}><X size={14} /></button></div>
    <label className="btn btn-secondary studio-upload">{r.artworkPath ? "Replace the artwork" : "Upload artwork"}<input type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.tif,.tiff,.pdf" onChange={(e) => { onArtwork(r.id, e.target.files?.[0]); e.target.value = ""; }} /></label>
    <label className="plan-switch"><input type="checkbox" checked={!!r.locked} onChange={(e) => set({ locked: e.target.checked })} /><span><b>Keep position</b></span></label>
    <details><summary>Name, page and exact size</summary>
      <label className="live-field">Name<input type="text" maxLength={120} placeholder={kind} value={r.name ?? ""} onChange={(e) => set({ name: e.target.value })} /></label>
      {!r.locked && wasLocked && <p className="studio-muted">Save the issue to move it to another page.</p>}
      {choices.length > 0 && <label className="live-field">Move to<Combobox value="" placeholder="Another page…" options={choices.map((c) => ({ value: String(c.pageNumber), label: `Page ${c.pageNumber}, keeps ${Math.round(c.retained * 100)}% of its text space` }))} onChange={(value) => { const next = value && moveIssueAd(state, r.id, Number(value)); if (!next) return; onChange(() => next); onMoved(Number(value)); onNotice(`The space moved to page ${value}.`); }} /></label>}
      <div className="studio-rect">{["X", "Y", "Width", "Height"].map((name, i) => <label className="live-field" key={name}>{name}<input aria-label={`Reservation ${name}`} type="number" disabled={r.locked} min={i < 2 ? 0 : 1} value={r.rect[i]} onChange={(e) => { const rect = [...r.rect] as IssueStudioReservation["rect"]; rect[i] = Number(e.target.value); set({ rect }); }} /></label>)}</div>
    </details>
  </div>;
}
