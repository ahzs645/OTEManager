import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import {
  RefreshCw,
  Save,
} from "lucide-react";
import {
  ensureIssueStudio,
  saveIssueStudio,
  archiveNativeFork,
} from "~/lib/issue-studio";
import { updateArticleContent, updateArticleIssue } from "~/lib/mutations";
import { PageBack } from "~/components/PageHeading";
import { LivePages } from "~/components/issue-studio/LivePages";
import { PlanView, type PlanSelection } from "~/components/issue-studio/PlanView";
import type { FoundStory } from "~/components/issue-studio/StoryPicker";
import { ProductionGuide } from "~/components/issue-studio/ProductionGuide";
import {
  mergePlannerRecipe,
  unlockedState,
  reconcileDepartedStories,
} from "../components/issue-studio/state";
import { DesignCraftWorkspace } from "./utilities.designcraft";
import type {
  IssueStudioState,
  IssueStudioReservation,
} from "../../shared/issue-studio";
import studioCss from "../components/issue-studio/studio.css?url";
import workspaceCss from "../components/designcraft/workspace.css?url";

export const Route = createFileRoute("/publications_/issues/$issueId/studio")({
  validateSearch: (search: Record<string, unknown>): { panel?: "cover" } =>
    search.panel === "cover" ? { panel: "cover" } : {},
  loader: async ({ params }) => ({ issueId: params.issueId }),
  component: IssueStudio,
  head: () => ({
    links: [
      { rel: "stylesheet", href: studioCss },
      { rel: "stylesheet", href: workspaceCss },
    ],
  }),
});

type StudioView = Awaited<ReturnType<typeof ensureIssueStudio>>;
type CompositionArtifact = { name: string; path: string; sha256?: string };
type CompositionJob = {
  id: string;
  status: string;
  artifacts?: CompositionArtifact[];
  diagnostics?: { message?: string };
  result?: {
    artifacts?: CompositionArtifact[];
    diagnostics?: { message?: string };
  };
  kind?: string;
  fork?: {
    id: string;
    name?: string;
    path: string;
    status: "active" | "archived";
    sourceRevision: number;
  };
};
const tooManyPages = (state: IssueStudioState) =>
  `The issue has ${state.pages.length} pages but the budget is ${state.pageBudget}. Raise the budget, remove open pages, or draft the issue again.`;
/** The issue with one story off its pages, its cover line and its layout record. */
const withoutStory = (state: IssueStudioState, id: string, keep: string[]) =>
  reconcileDepartedStories(
    { ...state, placements: state.placements.map((p) => (p.articleId === id ? { ...p, included: false, pageIds: [] } : p)) },
    keep,
  );
const copyState = (state: IssueStudioState): IssueStudioState =>
  JSON.parse(JSON.stringify(state));

function IssueStudio() {
  const [initial, setInitial] = useState<StudioView | null>(null);
  const [loadError, setLoadError] = useState("");
  const { issueId } = Route.useParams();
  const { panel } = Route.useSearch();
  useEffect(() => {
    let cancelled = false;
    setInitial(null);
    setLoadError("");
    ensureIssueStudio({ data: { issueId } }).then(
      (value) => {
        if (!cancelled) setInitial(value);
      },
      (error) => {
        if (!cancelled)
          setLoadError(
            error instanceof Error ? error.message : "Could not load issue",
          );
      },
    );
    return () => {
      cancelled = true;
    };
  }, [issueId]);
  if (loadError)
    return (
      <div className="studio-empty" role="alert">
        {loadError}
      </div>
    );
  if (!initial)
    return (
      <div className="studio-empty" role="status">
        Loading saved issue…
      </div>
    );
  return (
    <IssueStudioEditor
      key={issueId}
      initial={initial}
      issueId={issueId}
      coverOnly={panel === "cover"}
    />
  );
}

const fileHref = (path: string) => `/api/files/${path.split("/").map(encodeURIComponent).join("/")}`;
const KEY_FILES = new Set(["proof.pdf", "issue.designcraft", "issue.idml"]);
const inDesignHref = (issueId: string, jobId: string) => `/api/issue-studio/${encodeURIComponent(issueId)}/indesign-package?job=${encodeURIComponent(jobId)}`;
function JobFiles({ artifacts }: { artifacts: Array<{ name: string; path: string }> }) {
  return artifacts.map((artifact) => (
    <a key={artifact.path} href={fileHref(artifact.path)} download={artifact.name}>
      {artifact.name === "issue.designcraft"
        ? "Download DesignCraft document"
        : artifact.name === "proof.pdf"
          ? "Download PDF proof"
          : artifact.name === "issue.idml"
            ? "InDesign file only (IDML)"
            : artifact.name}
    </a>
  ));
}

export function IssueStudioEditor({
  initial,
  issueId,
  coverOnly = false,
}: {
  initial: StudioView;
  issueId: string;
  coverOnly?: boolean;
}) {
  const [view, setView] = useState<StudioView>(initial);
  const [state, setState] = useState<IssueStudioState>(() =>
    copyState(initial.state),
  );
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const [composing, setComposing] = useState(false);
  const compositionRetries = useRef(new Map<string, number>());
  const [lastJob, setLastJob] = useState<CompositionJob | null>(null);
  const [printProfile, setPrintProfile] = useState<File | null>(null);
  const [notice, setNotice] = useState("");
  // The story the last message is about, and the issue it came from, so the move can be taken back.
  const [moved, setMoved] = useState<{ notice: string; id: string; title: string; from: string | null } | null>(null);
  const [selection, setSelection] = useState<PlanSelection>({ kind: "add" });
  const [added, setAdded] = useState<string | null>(null);
  // What the Pages tab opens on when another tab sends the editor there.
  const [focus, setFocus] = useState<{ page?: number; room?: string }>({});
  const [session, setSession] = useState(0);
  const [designerExpanded, setDesignerOpen] = useState(false);
  const [tab, setTab] = useState<"pages" | "plan" | "proofs">("pages");
  const designerOpen = coverOnly || designerExpanded;
  const [pageRuleError, setPageRuleError] = useState("");
  const navigation = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  const snapshot = useRef<(() => Promise<Record<string, unknown>>) | undefined>(
    undefined,
  );
  const registerSnapshot = useCallback(
    (value?: () => Promise<Record<string, unknown>>) => {
      snapshot.current = value;
    },
    [],
  );

  const change = useCallback(
    (update: (value: IssueStudioState) => IssueStudioState) => {
      setState((value) => update(value));
      setDirty(true);
      setNotice("");
    },
    [],
  );

  const plannerChanged = useCallback((recipe: Record<string, unknown>) => {
    setState((value) => {
      if (JSON.stringify(value.plannerState) === JSON.stringify(recipe))
        return value;
      setDirty(true);
      return mergePlannerRecipe(value, recipe);
    });
  }, []);

  async function save(changed = state) {
    if (busy || pageRuleError) return null;
    if (changed.pages.length > state.pageBudget) {
      setNotice(tooManyPages(changed));
      return null;
    }
    setBusy(true);
    setNotice("");
    try {
      const savingState = snapshot.current
        ? mergePlannerRecipe(changed, await snapshot.current())
        : changed;
      const unlocked = unlockedState(view.state, savingState);
      const base = unlocked
        ? await saveIssueStudio({
            data: {
              issueId,
              expectedRevision: view.plan?.revision ?? 0,
              state: unlocked,
            },
          })
        : view;
      if (unlocked) setView(base);
      const next = await saveIssueStudio({
        data: {
          issueId,
          expectedRevision: base.plan?.revision ?? 0,
          state: savingState,
        },
      });
      setView(next);
      setState(copyState(next.state));
      setDirty(false);
      setNotice("Saved.");
      if (!designerOpen) setSession((value) => value + 1);
      return next;
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The issue could not be saved. Your changes remain here.",
      );
      return null;
    } finally {
      setBusy(false);
    }
  }

  /** Save an article's text from the page view and accept that revision for this issue. */
  async function saveArticleText(articleId: string, content: string) {
    setBusy(true);
    try {
      const result = await updateArticleContent({ data: { articleId, content } });
      if (!result.success) throw new Error(result.error);
      const next = await ensureIssueStudio({ data: { issueId } });
      const fresh = next.state.placements.find((p) => p.articleId === articleId);
      setView(next);
      change((value) => ({
        ...value,
        placements: value.placements.map((p) =>
          p.articleId === articleId && fresh
            ? {
                ...p,
                sourceRevision: fresh.currentSourceRevision,
                currentSourceRevision: fresh.currentSourceRevision,
                stale: false,
              }
            : p,
        ),
      }));
      setNotice("Article text saved. Save the issue to keep it on these pages.");
      return true;
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "The article was not saved",
      );
      return false;
    } finally {
      setBusy(false);
    }
  }

  /** An InDesign package of the pages as they are now: composed first when the saved proof is older. */
  async function downloadForInDesign() {
    const jobId = !dirty && proofJob && proofPath ? proofJob.id : (await composeSavedRevision())?.id;
    if (!jobId) return;
    const link = document.createElement("a");
    link.href = inDesignHref(issueId, jobId);
    link.download = "";
    link.click();
    setNotice("The InDesign package is downloading. Extract it, open issue.idml in InDesign and save a copy as INDD.");
  }

  async function composeSavedRevision(): Promise<CompositionJob | null> {
    const gap = (Array.isArray(state.plannerState?.savedPages) ? state.plannerState.savedPages as { pageNumber?: number; articleIds?: string[]; template?: { kind?: string; storyCount?: number } }[] : []).find(
      (p) => p.template?.kind === "story" && (p.articleIds?.length ?? 0) < (p.template.storyCount ?? 1),
    );
    if (gap) {
      setTab("pages");
      setNotice(`Page ${gap.pageNumber} lost a story in the plan. Check how it was laid out again, then make the PDF.`);
      return null;
    }
    if (printProfile && printProfile.size > 512 * 1024) {
      setNotice("Print profile must be 512 KB or smaller.");
      return null;
    }
    const saved = dirty ? await save() : view;
    if (!saved?.plan) return null;
    setBusy(true);
    setComposing(true);
    setNotice("Composing the saved revision with DesignCraft…");
    try {
      const profile = printProfile
        ? JSON.parse(await printProfile.text())
        : null;
      const digest = await crypto.subtle.digest(
        "SHA-256",
        new TextEncoder().encode(JSON.stringify(profile)),
      );
      const profileHash = Array.from(new Uint8Array(digest), (value) =>
        value.toString(16).padStart(2, "0"),
      )
        .join("")
        .slice(0, 16);
      const attemptKey = `${saved.plan.revision}-${profileHash}`;
      const retry = compositionRetries.current.get(attemptKey) ?? 0;
      const response = await fetch(
        `/api/issue-studio/${encodeURIComponent(issueId)}/compose`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expectedRevision: saved.plan.revision,
            idempotencyKey: `studio-${attemptKey}-${retry}`,
            ...(profile ? { profile } : {}),
          }),
        },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.error || "Composition failed");
      if (result.job.status === "failed")
        compositionRetries.current.set(attemptKey, retry + 1);
      setLastJob(result.job);
      setNotice(
        result.job.status === "completed" || result.job.status === "succeeded"
          ? "Saved revision composed in DesignCraft. Review the PDF proof and print checks before release."
          : `Composition ${result.job.status}: ${result.job.diagnostics?.message || "Inspect the recorded diagnostics."}`,
      );
      const next = await ensureIssueStudio({ data: { issueId } });
      setView(next);
      setState(copyState(next.state));
      return ["completed", "succeeded"].includes(result.job.status) ? result.job : null;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Composition failed");
      return null;
    } finally {
      setBusy(false);
      setComposing(false);
    }
  }

  async function attachNativeFork(file?: File) {
    if (!file) return;
    if (
      !/\.designcraft$/i.test(file.name) ||
      file.size > 64 * 1024 * 1024
    ) {
      setNotice(
        "Choose a saved .designcraft document up to 64 MB.",
      );
      return;
    }
    const saved = dirty ? await save() : view;
    if (!saved?.plan) return;
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("name", file.name);
      form.append("expectedRevision", String(saved.plan.revision));
      const response = await fetch(
        `/api/issue-studio/${encodeURIComponent(issueId)}/forks`,
        { method: "POST", body: form },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.error || "The document fork could not be saved");
      const next = await ensureIssueStudio({ data: { issueId } });
      setView(next);
      setNotice(
        "Manual document fork saved. Keep it active until editorial reconciliation is complete.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "The document fork could not be saved",
      );
    } finally {
      setBusy(false);
    }
  }
  async function archiveFork(forkId: string) {
    if (dirty) {
      setNotice("Save the issue before archiving a document fork.");
      return;
    }
    setBusy(true);
    try {
      const next = await archiveNativeFork({
        data: { issueId, forkId, expectedRevision: view.plan?.revision ?? 0 },
      });
      setView(next);
      setNotice("Document fork archived. Its saved file remains available.");
    } catch (error) {
      setNotice(
        error instanceof Error
          ? error.message
          : "Could not archive document fork",
      );
    } finally {
      setBusy(false);
    }
  }
  async function uploadReservationArtwork(reservationId: string, file?: File) {
    if (!file) return;
    const extension = file.name.split(".").pop()?.toLowerCase();
    if (
      !extension ||
      !["png", "jpg", "jpeg", "webp", "gif", "tif", "tiff", "pdf"].includes(
        extension,
      ) ||
      file.size > 16 * 1024 * 1024
    ) {
      setNotice("Choose image or PDF artwork up to 16 MB.");
      return;
    }
    setBusy(true);
    try {
      const form = new FormData();
      form.append("file", file);
      form.append("path", `assets/user-${reservationId}.${extension}`);
      const response = await fetch(
        `/api/issue-studio/${encodeURIComponent(issueId)}/assets`,
        { method: "POST", body: form },
      );
      const result = await response.json();
      if (!response.ok || !result.success)
        throw new Error(result.error || "Artwork upload failed");
      updateReservation(reservationId, {
        artworkPath: result.path,
        artworkStatus: "ready",
      });
      setNotice(
        "Artwork uploaded. Save the issue to attach it to the reservation.",
      );
    } catch (error) {
      setNotice(
        error instanceof Error ? error.message : "Artwork upload failed",
      );
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    if (dirty) {
      setNotice(
        "Save your changes before refreshing sources. A conflicting save keeps your changes here for review.",
      );
      return;
    }
    setBusy(true);
    try {
      const next = await ensureIssueStudio({ data: { issueId } });
      setView(next);
      setState(copyState(next.state));
      setSession((value) => value + 1);
      setNotice(
        "Sources refreshed. Changed placements are marked stale; recorded choices are preserved.",
      );
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Refresh failed");
    } finally {
      setBusy(false);
    }
  }

  /** Move a story into this issue or out of it. Changes here are saved first, so nothing is lost. */
  async function moveStory(id: string, to: string | null, current?: IssueStudioState) {
    if ((dirty || current) && !(await save(current))) return false;
    setBusy(true);
    try {
      const result = await updateArticleIssue({ data: { articleId: id, issueId: to } });
      if (!result.success) throw new Error(result.error);
      const next = await ensureIssueStudio({ data: { issueId } });
      setView(next);
      setState(copyState(next.state));
      setDirty(false);
      setSession((value) => value + 1);
      return true;
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "The story was not moved");
      return false;
    } finally {
      setBusy(false);
    }
  }
  const say = (notice: string, story: { id: string; title: string }, from: string | null) => {
    setNotice(notice);
    setMoved({ notice, id: story.id, title: story.title, from });
  };
  async function addStory(story: FoundStory) {
    if (!(await moveStory(story.id, issueId))) return false;
    setAdded(story.id);
    const other = story.issueId && story.publicationIssue;
    say(`“${story.title}” is in this issue now${other ? `, and out of ${other.title || `Issue ${other.issueNumber}`}` : ""}.`, story, story.issueId ?? null);
    return true;
  }
  async function takeOut(story: { id: string; title: string }) {
    const rest = state.placements.filter((p) => p.articleId !== story.id && p.included !== false).map((p) => p.articleId);
    const placed = savedRecipes.some((p) => p.articleIds?.includes(story.id));
    const without = placed ? withoutStory(state, story.id, rest) : undefined;
    if (!(await moveStory(story.id, null, without))) return false;
    setSelection({ kind: "add" });
    say(`“${story.title}” is out of this issue.`, story, issueId);
    return true;
  }
  async function takeBack() {
    if (!moved) return;
    if (await moveStory(moved.id, moved.from)) {
      setSelection({ kind: "add" });
      setNotice(`“${moved.title}” is back where it was.`);
    }
  }

  function updatePlacement(articleId: string, fields: Record<string, unknown>) {
    change((value) => {
      const updated = { ...value, placements: value.placements.map((p) => (p.articleId === articleId ? { ...p, ...fields } : p)) };
      return fields.included === false ? withoutStory(updated, articleId, updated.placements.filter((p) => p.included !== false).map((p) => p.articleId)) : updated;
    });
  }
  function updateReservation(
    id: string,
    fields: Partial<IssueStudioReservation>,
  ) {
    change((value) => ({
      ...value,
      reservations: value.reservations.map((reservation) =>
        reservation.id === id ? { ...reservation, ...fields } : reservation,
      ),
    }));
  }
  const savedRecipes = Array.isArray(state.plannerState?.savedPages)
    ? (state.plannerState.savedPages as Array<{
        id: string;
        articleIds?: string[];
      }>)
    : [];
  const departedPages = savedRecipes.filter((page) =>
    page.articleIds?.some(
      (id) => !view.articles.some((article) => article.id === id),
    ),
  );
  const activeJobs = [
    ...(lastJob ? [lastJob] : []),
    ...(view.jobs as unknown as CompositionJob[])
      .map((job) => ({ ...job, ...job.result }))
      .filter((job) => job.id !== lastJob?.id),
  ];

  const proofJob = activeJobs.find((job) => job.kind !== "native-fork" && ["completed", "succeeded"].includes(job.status));
  const proofFile = proofJob?.artifacts?.find((a) => a.name === "proof.pdf");
  const proofPath = proofFile && view.releaseReadiness.level === "DesignCraft checked" ? fileHref(proofFile.path) : null;

  const undoMove = moved && moved.notice === notice && (
    <button className="btn btn-secondary" disabled={busy} onClick={() => void takeBack()}>
      Undo
    </button>
  );
  return (
    <div className="issue-studio" data-tab={coverOnly ? "cover" : tab}>
      {navigation.status === "blocked" && (
        <div className="studio-stale" role="alert">
          This issue has unsaved changes.
          <div className="studio-actions">
            <button
              className="btn btn-primary"
              onClick={() => navigation.reset()}
            >
              Keep editing
            </button>
            <button
              className="btn btn-secondary"
              onClick={() => navigation.proceed()}
            >
              Leave without saving
            </button>
          </div>
        </div>
      )}
      <header className="studio-header">
        <div className="page-heading-row">
          <PageBack to="/publications" label="Publications" />
          <div>
            <h1>
              {view.issue.title || `Issue ${view.issue.issueNumber}`}{" "}
              <span>{coverOnly ? "Front cover" : "Issue Studio"}</span>
            </h1>
            <p className="studio-save-status" role="status">
              {dirty ? "Unsaved changes" : view.plan?.revision ? `Saved, revision ${view.plan.revision}` : "Nothing saved yet"}
              {proofPath && !dirty && <span className="studio-status-detail"> · The PDF is up to date</span>}
            </p>
          </div>
        </div>
        <div className="studio-actions">
          <Link
            to="/publications/issues/$issueId/studio"
            params={{ issueId }}
            search={coverOnly ? {} : { panel: "cover" }}
            className="btn btn-secondary"
            disabled={busy}
          >
            {coverOnly ? "Issue Studio" : "Front cover"}
          </Link>
          <button
            className="btn btn-secondary"
            onClick={() => void refresh()}
            disabled={busy}
          >
            <RefreshCw size={15} /> <span>Refresh stories</span>
          </button>
          <button
            className="btn btn-primary"
            onClick={() => void save()}
            disabled={busy || !dirty || !!pageRuleError}
          >
            <Save size={15} />{" "}
            {busy
              ? composing
                ? "Checking…"
                : "Saving…"
              : coverOnly
                ? "Save cover"
                : "Save issue"}
          </button>
        </div>
      </header>
      {!coverOnly && departedPages.length > 0 && (
        <div className="studio-stale" role="alert">
          {departedPages.length} saved page
          {departedPages.length === 1
            ? " references a story"
            : "s reference stories"}{" "}
          that left this issue. Reconcile these assignments before reopening the
          designer.
          <button
            className="btn btn-secondary"
            disabled={busy}
            onClick={() => {
              if (
                departedPages.some(
                  (page) => state.pages.find((p) => p.id === page.id)?.locked,
                )
              ) {
                setNotice(
                  "Unlock affected pages and save before reconciling departed story assignments.",
                );
                return;
              }
              change((value) =>
                reconcileDepartedStories(
                  value,
                  view.articles.map((article) => article.id),
                ),
              );
              setNotice(
                "Departed assignments removed. Save, then choose replacement stories or layouts on affected pages.",
              );
            }}
          >
            Remove departed story assignments
          </button>
        </div>
      )}
      {!coverOnly && (
        <div className="studio-tabs" role="tablist" aria-label="Issue Studio">
          {(
            [
              ["pages", "Pages"],
              ["plan", "Plan"],
              ["proofs", "Proofs"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              id={`studio-tab-${key}`}
              aria-selected={tab === key}
              aria-controls={`studio-panel-${key}`}
              onClick={() => {
                if (key !== "proofs" && designerExpanded && dirty) {
                  setNotice("Save the designer’s changes before leaving it.");
                  return;
                }
                if (key !== "proofs") setDesignerOpen(false);
                setFocus({});
                setNotice("");
                setTab(key);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
      {(coverOnly || tab !== "pages") && <div className="studio-message" role="status">{notice && <p className="live-notice">{notice}{undoMove}</p>}</div>}
      {!coverOnly && tab === "pages" && (
        <div role="tabpanel" id="studio-panel-pages" aria-labelledby="studio-tab-pages">
          <LivePages
            view={view}
            state={state}
            busy={busy}
            dirty={dirty}
            notice={notice}
            onState={change}
            onNotice={setNotice}
            onArticleText={saveArticleText}
            onCheck={() => void composeSavedRevision()}
            onSave={() => void save()}
            proof={proofPath}
            onInDesign={() => void downloadForInDesign()}
            noticeAction={undoMove}
            onAdd={addStory}
            focus={focus}
          />
        </div>
      )}
      <div
        id="studio-panel-plan"
        role={coverOnly ? undefined : "tabpanel"}
        aria-labelledby={coverOnly ? undefined : "studio-tab-plan"}
        hidden={!coverOnly && tab !== "plan"}
      >
      {!coverOnly && tab === "plan" && state.pages.length > state.pageBudget && (
        <div className="studio-stale" role="alert">
          {tooManyPages(state)}{" "}
          <button
            className="btn btn-secondary"
            onClick={() => change((s) => ({ ...s, pageBudget: s.pages.length }))}
          >
            Set the budget to {state.pages.length}
          </button>
        </div>
      )}
      {!coverOnly && tab === "plan" && (
        <PlanView
          view={view}
          state={state}
          busy={busy}
          onChange={change}
          onNotice={setNotice}
          selection={selection}
          onSelect={setSelection}
          added={added}
          onPlacement={updatePlacement}
          onRuleError={setPageRuleError}
          onAdd={addStory}
          onTakeOut={takeOut}
          onArtwork={(id, file) => void uploadReservationArtwork(id, file)}
          onOpen={(next) => {
            setFocus(next);
            setTab("pages");
          }}
        />
      )}
      </div>
      <div
        id="studio-panel-proofs"
        role={coverOnly ? undefined : "tabpanel"}
        aria-labelledby={coverOnly ? undefined : "studio-tab-proofs"}
        hidden={!coverOnly && tab !== "proofs"}
      >
      {!coverOnly && tab === "proofs" && <ProductionGuide />}
      <details className="studio-release" hidden={coverOnly || tab !== "proofs"}>
        <summary>
          {!dirty && view.releaseReadiness.ready
            ? "DesignCraft checks passed for the saved revision"
            : `Release checks: ${view.releaseReadiness.blockers.length}${dirty ? "+" : ""} unresolved`}
        </summary>
        <p className="studio-muted">
          {dirty
            ? "Save and recheck this issue after changes."
            : "Checks apply to the recorded revision and output."}
        </p>
        <ul>
          {view.releaseReadiness.blockers.map((blocker, index) => (
            <li key={`${blocker.code}-${index}`}>
              {blocker.message}
              {blocker.code === "story-approval" && blocker.articleId ? (
                <>
                  {" "}
                  <Link to="/article/$articleId" params={{ articleId: blocker.articleId }}>
                    Review it
                  </Link>
                </>
              ) : (
                (blocker.articleId || blocker.pageNumber) && (
                  <>
                    {" "}
                    <button
                      className="btn btn-ghost"
                      onClick={() => {
                        const { articleId, pageNumber } = blocker, onPages = blocker.code === "unplaced-story" || blocker.code === "open-page";
                        setFocus(onPages ? (articleId ? { room: articleId } : { page: pageNumber }) : {});
                        if (articleId) setSelection({ kind: "story", id: articleId });
                        else if (pageNumber) setSelection({ kind: "page", number: pageNumber });
                        setDesignerOpen(false);
                        setTab(onPages ? "pages" : "plan");
                      }}
                    >
                      Show
                    </button>
                  </>
                )
              )}
            </li>
          ))}
        </ul>
      </details>
      <section className="studio-panel" hidden={coverOnly}>
          <div className="studio-history">
            <h2>Proofs and files</h2>
            <p className="studio-muted">
              {view.revisions.length} recorded revision
              {view.revisions.length === 1 ? "" : "s"}. Review the PDF
              proof before release.
            </p>
            {activeJobs.slice(0, 8).map((job) => (
              <div className="studio-job" key={job.id}>
                <strong>
                  {job.kind === "native-fork"
                    ? `Edited DesignCraft document · ${job.fork?.status || job.status}`
                    : job.kind === "adobe-report"
                      ? "Archived validation record"
                      : `DesignCraft composition · ${job.status}`}
                </strong>
                {job.kind === "adobe-report" ? (
                  <p>
                    Historical record. Use Release checks for the current proof.
                  </p>
                ) : job.kind !== "native-fork" && job.status === "completed" ? (
                  <p>
                    DesignCraft checked this proof. Review the PDF and release
                    checks before sending it to the printer.
                  </p>
                ) : (
                  job.diagnostics?.message && <p>{job.diagnostics.message}</p>
                )}
                {job.artifacts && (
                  <>
                    {["completed", "succeeded"].includes(job.status) && job.artifacts.some((a) => a.name === "issue.idml") && job.artifacts.some((a) => a.name === "document-fonts.zip") && (
                      <a href={inDesignHref(issueId, job.id)} download>
                        Download for InDesign, with fonts and pictures
                      </a>
                    )}
                    <JobFiles artifacts={job.artifacts.filter((a) => KEY_FILES.has(a.name))} />
                    {job.artifacts.some((a) => !KEY_FILES.has(a.name)) && (
                      <details>
                        <summary>Working files and reports</summary>
                        <JobFiles artifacts={job.artifacts.filter((a) => !KEY_FILES.has(a.name))} />
                      </details>
                    )}
                  </>
                )}
                {job.fork && (
                  <>
                    <a
                      href={`/api/files/${job.fork.path.split("/").map(encodeURIComponent).join("/")}`}
                      download={job.fork.name}
                    >
                      {job.fork.name || "Saved document"}
                    </a>
                    {job.fork.status === "active" && (
                      <button
                        className="btn btn-secondary"
                        disabled={busy || dirty}
                        onClick={() => void archiveFork(job.id)}
                      >
                        Archive reconciled fork
                      </button>
                    )}
                  </>
                )}
              </div>
            ))}
            <label className="btn btn-secondary studio-upload">
              Attach an edited DesignCraft document
              <input
                type="file"
                accept=".designcraft"
                onChange={(event) => {
                  void attachNativeFork(event.target.files?.[0]);
                  event.target.value = "";
                }}
              />
            </label>
          </div>
      </section>
      <div className="studio-compose-bar" hidden={coverOnly}>
        <div>
          <label className="btn btn-secondary studio-upload">
            {printProfile ? `Printer profile: ${printProfile.name}` : "Choose a printer profile"}
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(event) =>
                setPrintProfile(event.target.files?.[0] || null)
              }
            />
          </label>
          <p className="studio-muted">
            Makes the editable DesignCraft document, the PDF and the print checks for the saved revision. A draft needs no printer profile.
          </p>
        </div>
        <button
          className="btn btn-primary"
          disabled={busy || !state.pages.length || !!pageRuleError}
          onClick={() => void composeSavedRevision()}
        >
          {composing ? "Composing saved revision…" : "Compose saved revision"}
        </button>
      </div>
      <section className="studio-designer" inert={busy}>
        {!coverOnly && (
          <div className="studio-panel-heading">
            <div>
              <h2>Design & compose</h2>
              <p className="studio-muted">
                Save issue settings before opening the designer. Save again
                after changing layouts.
              </p>
            </div>
            <button
              className="btn btn-primary"
              disabled={busy}
              onClick={async () => {
                if (dirty && !(await save())) return;
                setDesignerOpen((value) => !value);
              }}
            >
              {designerOpen ? "Close designer" : "Open designer"}
            </button>
          </div>
        )}
        {designerOpen && (
          <>
            {!coverOnly && (
              <p className="studio-editor-note">
                Native editor changes are a document fork: save the document
                from the editor’s File menu. Recipe regeneration does not
                include those freeform edits.
              </p>
            )}
            <DesignCraftWorkspace
              key={`${issueId}-${session}-${coverOnly ? "cover" : "issue"}`}
              studio={{
                issueId,
                state,
                coverOnly,
                onPlannerState: plannerChanged,
                onRegisterSnapshot: registerSnapshot,
              }}
            />
          </>
        )}
      </section>
      </div>
    </div>
  );
}
