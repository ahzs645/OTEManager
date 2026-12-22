import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, Plus, Search, X } from "lucide-react";
import { StatusBadge } from "~/components/Layout";
import type { IssueStudioView } from "~/lib/issue-studio";
import { getArticles } from "~/lib/queries";

export type FoundStory = Awaited<ReturnType<typeof getArticles>>["articles"][number];
type Issue = NonNullable<FoundStory["publicationIssue"]>;

export const wordsIn = (text: string | null | undefined) => (text || "").trim().split(/\s+/).filter(Boolean).length;
export const count = (n: number, one: string, many = `${one}s`) => `${n.toLocaleString("en-CA")} ${n === 1 ? one : many}`;
const issueName = (issue: Issue) => {
  const number = `Volume ${issue.volume.volumeNumber} Issue ${issue.issueNumber}`;
  return issue.title && !number.endsWith(issue.title) ? `${issue.title}, ${number}` : number;
};
const authorOf = (a: FoundStory) => (a.author ? `${a.author.givenName} ${a.author.surname}`.trim() : "");

/**
 * Search every story and put one straight into this issue. With nothing typed it offers the stories
 * that belong to no issue, approved ones first. A story in another issue is moved, after a check.
 */
export function StoryPicker({ view, busy, onAdd, whereIs, onShow, focus = false, children }: {
  view: IssueStudioView; busy: boolean; focus?: boolean;
  /** Assigns the story to this issue. */
  onAdd: (story: FoundStory) => Promise<boolean>;
  /** Where a story that is already in this issue stands, and what showing it does. */
  whereIs: (articleId: string) => string; onShow: (articleId: string) => void;
  children?: ReactNode;
}) {
  const [search, setSearch] = useState(""), [found, setFound] = useState<{ query: string; list: FoundStory[]; total: number } | null>(null), [error, setError] = useState("");
  const [free, setFree] = useState<{ ready: FoundStory[]; rest: FoundStory[] } | null>(null), [moving, setMoving] = useState<string | null>(null), [adding, setAdding] = useState<string | null>(null);
  const query = search.trim(), issueId = view.issue.id, input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (focus) input.current?.focus({ preventScroll: true }); }, [focus]);

  useEffect(() => {
    let cancelled = false;
    setMoving(null);
    if (!query) { setFound(null); return; }
    const timer = setTimeout(() => {
      getArticles({ data: { search: query, limit: 40 } }).then(
        (r) => { if (!cancelled) { setFound({ query, list: r.articles.filter((a) => a.issueId !== issueId), total: r.total }); setError(""); } },
        (e) => { if (!cancelled) setError(e instanceof Error ? e.message : "The search did not work"); },
      );
    }, 220);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [query, issueId, view]);

  useEffect(() => {
    let cancelled = false;
    const list = (status?: string) => getArticles({ data: { ...(status ? { status } : {}), unassigned: true, limit: 60 } }).then((r) => r.articles.filter((a) => !a.issueId));
    Promise.all([Promise.all(["Ready for Publication", "In Editing", "Approved"].map(list)), list()]).then(
      ([approved, all]) => {
        if (cancelled) return;
        const ready = approved.flat(), taken = new Set(ready.map((a) => a.id));
        setFree({ ready, rest: all.filter((a) => !taken.has(a.id) && a.internalStatus !== "Published") });
      },
      () => { if (!cancelled) setFree({ ready: [], rest: [] }); },
    );
    return () => { cancelled = true; };
  }, [view]);

  const add = async (story: FoundStory) => { setAdding(story.id); setMoving(null); await onAdd(story); setAdding(null); };
  const row = (story: FoundStory) => {
    const other = story.issueId ? story.publicationIssue : null, name = other ? issueName(other) : "another issue";
    return <li key={story.id} data-story={story.id}>
      <div className="picker-story">
        <strong>{story.title}</strong>
        <small>{[authorOf(story), count(wordsIn(story.content), "word")].filter(Boolean).join(" · ")} <StatusBadge status={story.internalStatus} /></small>
        {story.issueId && <small className="picker-from">In {name}</small>}
      </div>
      {moving !== story.id && <button type="button" className="btn btn-secondary" disabled={busy || !!adding} aria-label={`${story.issueId ? "Move" : "Add"} “${story.title}” to this issue`} onClick={() => (story.issueId ? setMoving(story.id) : void add(story))}>{adding === story.id ? "Adding…" : story.issueId ? <><ArrowRight size={14} /> Move here</> : <><Plus size={14} /> Add</>}</button>}
      {moving === story.id && <div className="studio-confirm" role="group" aria-label="Move this story">
        <p>This takes it out of {name}, and off its pages there.</p>
        <button type="button" className="btn btn-primary" autoFocus onClick={() => void add(story)}>Move it</button>
        <button type="button" className="btn btn-ghost" onClick={() => setMoving(null)}>Cancel</button>
      </div>}
    </li>;
  };
  const group = (title: string, list: FoundStory[]) => list.length > 0 && <section><h3>{title} <span>{list.length}</span></h3><ul>{list.map(row)}</ul></section>;
  const terms = query.toLowerCase().split(/\s+/), here = query ? view.articles.filter((a) => terms.every((t) => `${a.title} ${a.displayAuthor}`.toLowerCase().includes(t))) : [];
  const waiting = query ? found?.query !== query && !error : !free;

  return <div className="picker">
    <div className="studio-find">
      <Search size={15} aria-hidden="true" />
      <input ref={input} type="search" aria-label="Find stories to add" placeholder="Search every story by title or author" value={search} onChange={(e) => setSearch(e.target.value)} />
      {search && <button type="button" aria-label="Clear the search" onClick={() => { setSearch(""); input.current?.focus(); }}><X size={14} /></button>}
    </div>
    {children}
    <div role="status" className="picker-status">{error || (waiting ? (query ? "Searching…" : "Looking for stories…") : "")}</div>
    {query ? <>
      {here.length > 0 && <section><h3>Already in this issue <span>{here.length}</span></h3><ul>{here.map((a) => <li key={a.id}><div className="picker-story"><strong>{a.title}</strong><small>{a.displayAuthor} · {whereIs(a.id)}</small></div><button type="button" className="btn btn-ghost" onClick={() => onShow(a.id)}>Show</button></li>)}</ul></section>}
      {found && <>{group("In no issue", found.list.filter((a) => !a.issueId))}{group("In another issue", found.list.filter((a) => a.issueId))}</>}
      {!waiting && !error && !here.length && !found?.list.length && <p className="studio-empty">No story matches “{query}”.</p>}
      {found && found.total > 40 && <p className="studio-muted">Showing the newest 40. Type more to narrow it down.</p>}
    </> : free && <>
      {group("Approved, in no issue", free.ready)}
      {group("Not approved yet, in no issue", free.rest)}
      {!free.ready.length && !free.rest.length && <p className="studio-empty">Every story belongs to an issue. Search to move one here.</p>}
    </>}
  </div>;
}
