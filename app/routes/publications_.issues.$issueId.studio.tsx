import { Combobox } from "~/components/Combobox";
import { useCallback, useEffect, useRef, useState } from "react";
import { createFileRoute, Link, useBlocker } from "@tanstack/react-router";
import {
  LockKeyhole,
  Plus,
  RefreshCw,
  Save,
  Search,
  X,
} from "lucide-react";
import {
  ensureIssueStudio,
  saveIssueStudio,
  archiveNativeFork,
} from "~/lib/issue-studio";
import { getArticles } from "~/lib/queries";
import { updateArticleContent, updateArticleIssue } from "~/lib/mutations";
import { StatusBadge } from "~/components/Layout";
import { hasPassedApproval } from "../../shared/model";
import { PageBack } from "~/components/PageHeading";
import { LivePages } from "~/components/issue-studio/LivePages";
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
import { moveIssueAd, suggestAdPages } from "../../shared/issue-studio-ad-placement";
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
type SearchArticle = Awaited<
  ReturnType<typeof getArticles>
>["articles"][number];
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
type ImageChoice = {
  attachmentId: string;
  caption?: string;
  credit?: string;
  crop?: { x: number; y: number };
};
const tooManyPages = (state: IssueStudioState) =>
  `The issue has ${state.pages.length} pages but the budget is ${state.pageBudget}. Raise the budget, remove open pages, or draft the issue again.`;
const wordsIn = (text: string | null | undefined) =>
  (text || "").trim().split(/\s+/).filter(Boolean).length;
/** A page of text with its photos holds about this many words at the house size. */
const WORDS_PER_PAGE = 800;
const reservationFootprints = {
  quarter: [384, 420, 336, 324],
  bottom: [36, 600, 684, 144],
  side: [552, 100, 168, 644],
  "vertical-half": [378, 100, 342, 644],
  full: [36, 100, 684, 644],
  "back-page": [0, 0, 756, 792],
} as const;
const copyState = (state: IssueStudioState): IssueStudioState =>
  JSON.parse(JSON.stringify(state));

function AdPageChoices({state, reservation, onMove}: {
  state: IssueStudioState;
  reservation: IssueStudioReservation;
  onMove: (page: number) => void;
}) {
  const [selection, setSelection] = useState<number>();
  const choices = suggestAdPages(state, reservation);
  const selected = choices.find(choice => choice.pageNumber === selection) ?? choices[0];
  if (!selected) return null;
  return (
    <div>
      <label className="studio-field">
        Find room for this ad
        <Combobox
          value={String(selected.pageNumber)}
          onChange={(pageNumber) => setSelection(Number(pageNumber))}
          options={choices.map((choice) => ({
            value: String(choice.pageNumber),
            label: `Page ${choice.pageNumber} · ${Math.round(choice.retained * 100)}% of text-frame area kept`,
          }))}
        />
      </label>
      <button className="btn btn-secondary" onClick={() => onMove(selected.pageNumber)}>
        Move to page {selected.pageNumber}
      </button>
    </div>
  );
}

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
  const [search, setSearch] = useState("");
  const [results, setResults] = useState<SearchArticle[]>([]);
  const [searching, setSearching] = useState(false);
  const [selectedArticle, setSelectedArticle] = useState<string | null>(
    initial.articles[0]?.id ?? null,
  );
  const [selectedPage, setSelectedPage] = useState(1);
  const [session, setSession] = useState(0);
  const [designerExpanded, setDesignerOpen] = useState(false);
  const [tab, setTab] = useState<"pages" | "plan" | "proofs">("pages");
  // Phones show one part of the plan at a time.
  const [planView, setPlanView] = useState<"stories" | "story" | "map">("stories");
  const designerOpen = coverOnly || designerExpanded;
  const [allowedPageDraft, setAllowedPageDraft] = useState("");
  const [pageRuleError, setPageRuleError] = useState("");
  useEffect(() => {
    const allowed = state.placements.find(
      (p) => p.articleId === selectedArticle,
    )?.allowedPages;
    setAllowedPageDraft(Array.isArray(allowed) ? allowed.join(", ") : "");
    setPageRuleError("");
  }, [selectedArticle]);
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

  useEffect(() => {
    let cancelled = false;
    if (!search.trim()) {
      setResults([]);
      return;
    }
    const timeout = setTimeout(async () => {
      setSearching(true);
      try {
        const value = await getArticles({
          data: { search: search.trim(), limit: 30 },
        });
        if (!cancelled)
          setResults(value.articles.filter((a) => a.issueId !== issueId));
      } catch (error) {
        if (!cancelled)
          setNotice(
            error instanceof Error ? error.message : "Article search failed",
          );
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timeout);
    };
  }, [search, issueId]);

  // Approved stories that belong to no issue yet, for filling space.
  const [ready, setReady] = useState<SearchArticle[] | null>(null);
  useEffect(() => {
    if (tab !== "plan" || coverOnly) return;
    let cancelled = false;
    Promise.all(
      ["Approved", "In Editing", "Ready for Publication"].map((status) =>
        getArticles({ data: { status, limit: 200 } }),
      ),
    ).then(
      (lists) => {
        if (!cancelled)
          setReady(lists.flatMap((l) => l.articles).filter((a) => !a.issueId));
      },
      () => {
        if (!cancelled) setReady([]);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [tab, coverOnly, view]);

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

  async function save() {
    if (busy || pageRuleError) return null;
    if (state.pages.length > state.pageBudget) {
      setNotice(tooManyPages(state));
      return null;
    }
    setBusy(true);
    setNotice("");
    try {
      const savingState = snapshot.current
        ? mergePlannerRecipe(state, await snapshot.current())
        : state;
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

  async function assign(article: SearchArticle) {
    if (dirty && !(await save())) return;
    setBusy(true);
    try {
      const result = await updateArticleIssue({
        data: { articleId: article.id, issueId },
      });
      if (!result.success) throw new Error(result.error);
      const next = await ensureIssueStudio({ data: { issueId } });
      setView(next);
      setState(copyState(next.state));
      setSelectedArticle(article.id);
      setSearch("");
      setResults([]);
      setSession((value) => value + 1);
      setNotice(`“${article.title}” is now assigned to this issue.`);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : "Assignment failed");
    } finally {
      setBusy(false);
    }
  }

  function updatePlacement(articleId: string, fields: Record<string, unknown>) {
    change((value) => {
      let updated = {
        ...value,
        placements: value.placements.map((p) =>
          p.articleId === articleId
            ? {
                ...p,
                ...fields,
                ...(fields.included === false ? { pageIds: [] } : {}),
              }
            : p,
        ),
      };
      if (fields.included === false)
        updated = reconcileDepartedStories(
          updated,
          updated.placements
            .filter((p) => p.included !== false)
            .map((p) => p.articleId),
        );
      return updated;
    });
  }
  function addReservation(
    kind: IssueStudioReservation["kind"],
    footprint: keyof typeof reservationFootprints,
    pageNumber = selectedPage,
  ) {
    const rect = reservationFootprints[footprint];
    change((value) => ({
      ...value,
      reservations: [
        ...value.reservations,
        {
          id: `reservation-${crypto.randomUUID()}`,
          pageNumber,
          rect: [...rect],
          kind,
          artworkStatus: "pending",
          locked: kind === "booked-ad",
        },
      ],
    }));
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
  const article = view.articles.find((a) => a.id === selectedArticle);
  const placement = state.placements.find(
    (p) => p.articleId === selectedArticle,
  );
  const images =
    article?.attachments.filter((a) =>
      ["photo", "graphic"].includes(a.attachmentType),
    ) ?? [];
  const imageChoices: ImageChoice[] = Array.isArray(placement?.imageChoices)
    ? (placement.imageChoices as ImageChoice[])
    : images
        .filter((image) => image.includeInExport !== false)
        .map((image) => ({
          attachmentId: image.id,
          caption: image.caption ?? "",
        }));
  const printing = view.articles.filter(
    (a) => state.placements.find((p) => p.articleId === a.id)?.included !== false,
  );
  const approved = printing.filter((a) => hasPassedApproval(a.internalStatus)).length;
  const words = printing.reduce((n, a) => n + wordsIn(a.content), 0);
  const openPages = Array.isArray(state.plannerState?.savedPages)
    ? (state.plannerState.savedPages as { open?: boolean }[]).filter((p) => p.open).length
    : 0;
  const unplaced = state.placements.filter(
    (p) => p.included !== false && !p.pageIds.length,
  ).length;
  const stale = state.placements.filter((p) => p.stale).length;
  const pendingAds = state.reservations.filter(
    (r) =>
      r.kind === "booked-ad" && (r.artworkStatus !== "ready" || !r.artworkPath),
  ).length;
  const backPageReserved = state.reservations.some(
    (reservation) =>
      reservation.pageNumber === state.pageBudget &&
      reservation.kind === "booked-ad" &&
      reservation.rect.every(
        (coordinate, index) => coordinate === reservationFootprints["back-page"][index],
      ),
  );
  const page = state.pages.find((p) => p.pageNumber === selectedPage);
  const reserved = state.reservations.filter(
    (r) => r.pageNumber === selectedPage,
  );

  const savedRecipes = Array.isArray(state.plannerState?.savedPages)
    ? (state.plannerState.savedPages as Array<{
        id: string;
        articleIds?: string[];
      }>)
    : [];
  const pageLabel = (number: number) => {
    const saved = (savedRecipes as {
      pageNumber?: number;
      open?: boolean;
      articleIds?: string[];
      template?: { kind?: string; name?: string };
    }[]).find((p, i) => (p.pageNumber ?? i + 1) === number);
    if (!saved || saved.open) return "Open page";
    if (saved.template?.kind === "cover") return "Front cover";
    const titles = (saved.articleIds ?? []).map(
      (id) => view.articles.find((a) => a.id === id)?.title ?? "A story that left",
    );
    return titles.join(" · ") || saved.template?.name || "Layout saved";
  };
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
            <p>
              {coverOnly
                ? "Choose a layout and artwork for page 1."
                : "Plan the issue, reserve space, and keep design decisions with your articles."}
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
            <RefreshCw size={15} /> <span>Refresh sources</span>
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
      <div className="studio-save-status" role="status">
        {dirty
          ? "Unsaved changes"
          : `Saved revision ${view.plan?.revision ?? 0}`}{" "}
        {!coverOnly && (
          <>
<span className="studio-status-detail">
              · {dirty ? "Stale" : view.releaseReadiness.level}. The PDF gives
              the final text fit.
            </span>{" "}
          </>
        )}
        {notice && <strong>{notice}</strong>}
      </div>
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
                setTab(key);
              }}
            >
              {label}
            </button>
          ))}
        </div>
      )}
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
            onAddStories={() => setTab("plan")}
          />
        </div>
      )}
      <div
        id="studio-panel-plan"
        role={coverOnly ? undefined : "tabpanel"}
        aria-labelledby={coverOnly ? undefined : "studio-tab-plan"}
        hidden={!coverOnly && tab !== "plan"}
        data-view={planView}
      >
      {!coverOnly && (
        <div className="studio-plan-views" role="group" aria-label="Part of the plan">
          <button aria-pressed={planView !== "map"} onClick={() => setPlanView("stories")}>Stories</button>
          <button aria-pressed={planView === "map"} onClick={() => setPlanView("map")}>Page map</button>
        </div>
      )}
      <div
        className="studio-summary"
        aria-label="Issue capacity"
        hidden={coverOnly}
      >
        <div>
          <strong>{state.pageBudget}</strong>
          <span>Page budget</span>
        </div>
        <div>
          <strong>{state.pages.length}</strong>
          <span>Planned pages</span>
        </div>
        <div>
          <strong>{unplaced}</strong>
          <span>Unplaced stories</span>
        </div>
        <div>
          <strong>{state.reservations.length}</strong>
          <span>Reserved spaces</span>
        </div>
        <div className={approved < printing.length ? "studio-attention" : ""}>
          <strong>
            {approved} of {printing.length}
          </strong>
          <span>Stories approved</span>
        </div>
        <div>
          <strong>{words.toLocaleString("en-CA")}</strong>
          <span>
            Words, about {Math.max(1, Math.round(words / WORDS_PER_PAGE))} page
            {Math.round(words / WORDS_PER_PAGE) > 1 ? "s" : ""}
          </span>
        </div>
        {openPages > 0 && (
          <div>
            <strong>{openPages}</strong>
            <span>Open pages</span>
          </div>
        )}
        <div className={stale ? "studio-attention" : ""}>
          <strong>{stale}</strong>
          <span>Stale placements</span>
        </div>
        <div className={pendingAds ? "studio-attention" : ""}>
          <strong>{pendingAds}</strong>
          <span>Booked ads awaiting artwork</span>
        </div>
      </div>
      {!coverOnly && state.pages.length > state.pageBudget && (
        <div className="studio-stale" role="alert">
          {tooManyPages(state)}
          <button
            className="btn btn-secondary"
            onClick={() => change((s) => ({ ...s, pageBudget: s.pages.length }))}
          >
            Set the budget to {state.pages.length}
          </button>
        </div>
      )}
      <fieldset className="studio-grid" disabled={busy} hidden={coverOnly}>
        <aside className="studio-panel studio-articles">
          <div className="studio-panel-heading">
            <h2>
              Articles <span>{view.articles.length}</span>
            </h2>
          </div>
          <label className="studio-search">
            <Search size={15} />
            <input
              aria-label="Find articles to add"
              placeholder="Find title or author to add…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          {searching && <p className="studio-muted">Searching…</p>}
          {search.trim() && !searching && !results.length && (
            <p className="studio-muted">No additional articles match.</p>
          )}
          {results.map((result) => (
            <div className="studio-search-result" key={result.id}>
              <strong>{result.title}</strong>
              <small className="studio-muted">
                <StatusBadge status={result.internalStatus} />{" "}
                {wordsIn(result.content)} words
                {result.publicationIssue &&
                  ` · Now in ${result.publicationIssue.title || `Issue ${result.publicationIssue.issueNumber}`}, which it would leave`}
              </small>
              <button
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => void assign(result)}
              >
                <Plus size={13} />
                {result.issueId ? "Move to this issue" : "Add to issue"}
              </button>
            </div>
          ))}
          {!search.trim() && !!ready?.length && (
            <details className="studio-ready" open={openPages > 0}>
              <summary>Approved, with no issue yet ({ready.length})</summary>
              {ready.slice(0, 20).map((result) => (
                <div className="studio-search-result" key={result.id}>
                  <strong>{result.title}</strong>
                  <small className="studio-muted">
                    {wordsIn(result.content)} words
                  </small>
                  <button
                    className="btn btn-secondary"
                    disabled={busy}
                    onClick={() => void assign(result)}
                  >
                    <Plus size={13} /> Add to issue
                  </button>
                </div>
              ))}
              {ready.length > 20 && (
                <p className="studio-muted">Search above for the others.</p>
              )}
            </details>
          )}
          <div className="studio-article-list">
            {view.articles.map((item) => {
              const p = state.placements.find(
                (value) => value.articleId === item.id,
              );
              return (
                <button
                  key={item.id}
                  className={`studio-article ${selectedArticle === item.id ? "selected" : ""}`}
                  onClick={() => {
                    setSelectedArticle(item.id);
                    setPlanView("story");
                  }}
                >
                  <strong>{item.title}</strong>
                  <span>{item.displayAuthor}</span>
                  <span>
                    <StatusBadge status={item.internalStatus} />{" "}
                    {wordsIn(item.content)} words
                  </span>
                  <small>
                    {p?.included === false
                      ? "Excluded from layout"
                      : p?.pageIds.length
                        ? `${p.pageIds.length} page${p.pageIds.length === 1 ? "" : "s"}`
                        : "Unplaced"}
                    {p?.stale ? " · Stale source" : ""}
                    {p?.locked ? " · Locked" : ""}
                  </small>
                </button>
              );
            })}
            {!view.articles.length && (
              <p className="studio-empty">
                Start with the page budget and ad reservations. Add articles
                whenever they are ready.
              </p>
            )}
          </div>
        </aside>
        <section className="studio-panel studio-pages">
          <div className="studio-panel-heading">
            <h2>Issue map</h2>
            <label>
              Pages{" "}
              <input
                className="studio-number"
                aria-label="Page budget"
                type="number"
                min={1}
                max={128}
                value={state.pageBudget}
                onChange={(e) => {
                  const value = Number(e.target.value);
                  if (Number.isInteger(value) && value > 0 && value <= 128)
                    change((s) => ({ ...s, pageBudget: value }));
                }}
              />
            </label>
          </div>
          <label className="studio-house-style">
            House style
            <Combobox
              value={state.houseStyle}
              onChange={(houseStyle) => change((value) => ({ ...value, houseStyle }))}
              options={[
                { value: "ote-2025", label: "OTE 2025–26" },
                { value: "ote-2024", label: "OTE 2024–25" },
                { value: "classic", label: "Classic" },
              ]}
            />
          </label>
          <div className="studio-page-map">
            {Array.from({ length: state.pageBudget }, (_, index) => {
              const number = index + 1,
                saved = state.pages.find((p) => p.pageNumber === number),
                ads = state.reservations.filter((r) => r.pageNumber === number);
              return (
                <button
                  key={number}
                  className={`studio-page ${selectedPage === number ? "selected" : ""} ${saved ? "planned" : ""}`}
                  onClick={() => setSelectedPage(number)}
                  aria-label={`Page ${number}: ${pageLabel(number)}`}
                >
                  <span>
                    {number}
                    {saved?.locked && <LockKeyhole size={12} />}
                  </span>
                  <div>{pageLabel(number)}</div>
                  {ads.length > 0 && <small>{ads.length} reserved</small>}
                </button>
              );
            })}
          </div>
          <div className="studio-page-inspector">
            <h3>Page {selectedPage}</h3>
            {page && (
              <label className="studio-check">
                <input
                  type="checkbox"
                  checked={!!page.locked}
                  onChange={(e) =>
                    change((s) => ({
                      ...s,
                      pages: s.pages.map((p) =>
                        p.id === page.id
                          ? { ...p, locked: e.target.checked }
                          : p,
                      ),
                    }))
                  }
                />{" "}
                Keep this page layout
              </label>
            )}
            <div className="studio-reserve-actions">
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("booked-ad", "quarter")}
              >
                <Plus size={13} /> Quarter-page ad
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("booked-ad", "bottom")}
              >
                Bottom ad
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("booked-ad", "side")}
              >
                Side ad
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("booked-ad", "vertical-half")}
              >
                Vertical half-page ad
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("booked-ad", "full")}
              >
                Full-page ad
              </button>
              <button
                className="btn btn-secondary"
                disabled={backPageReserved}
                onClick={() => {
                  setSelectedPage(state.pageBudget);
                  addReservation("booked-ad", "back-page", state.pageBudget);
                }}
              >
                Reserve back page for an ad
              </button>
              <button
                className="btn btn-secondary"
                onClick={() => addReservation("editorial", "quarter")}
              >
                Fixed feature
              </button>
            </div>
            {reserved.map((reservation) => (
              <div className="studio-reservation" key={reservation.id}>
                <div>
                  <strong>
                    {reservation.kind === "booked-ad"
                      ? "Booked advertisement"
                      : reservation.kind === "house-ad"
                        ? "House advertisement"
                        : "Fixed editorial space"}
                  </strong>
                  <button
                    aria-label="Remove reservation"
                    disabled={reservation.locked}
                    className="btn btn-ghost"
                    onClick={() =>
                      change((s) => ({
                        ...s,
                        reservations: s.reservations.filter(
                          (r) => r.id !== reservation.id,
                        ),
                      }))
                    }
                  >
                    <X size={14} />
                  </button>
                </div>
                {!designerOpen && !reservation.locked && view.state.reservations.find(item => item.id === reservation.id)?.locked && (
                  <p className="studio-muted">Save the unlocked reservation to choose another page.</p>
                )}
                {!designerOpen && !view.state.reservations.find(item => item.id === reservation.id)?.locked && (
                  <AdPageChoices
                    state={state}
                    reservation={reservation}
                    onMove={number => {
                      const next = moveIssueAd(state, reservation.id, number);
                      if (!next) return;
                      change(() => next);
                      setSelectedPage(number);
                      setNotice("Ad moved. Save the issue and compose a new proof to check text fit.");
                    }}
                  />
                )}
                <label className="studio-field">
                  Placeholder label
                  <input
                    type="text"
                    maxLength={120}
                    value={reservation.name ?? ""}
                    onChange={(e) =>
                      updateReservation(reservation.id, { name: e.target.value })
                    }
                  />
                </label>
                <div className="studio-rect">
                  {["X", "Y", "Width", "Height"].map((label, index) => (
                    <label key={label}>
                      {label}
                      <input
                        aria-label={`Reservation ${label}`}
                        type="number"
                        disabled={reservation.locked}
                        min={index < 2 ? 0 : 1}
                        value={reservation.rect[index]}
                        onChange={(e) => {
                          const rect = [
                            ...reservation.rect,
                          ] as IssueStudioReservation["rect"];
                          rect[index] = Number(e.target.value);
                          updateReservation(reservation.id, { rect });
                        }}
                      />
                    </label>
                  ))}
                </div>
                <label className="studio-artwork-upload">
                  Upload artwork
                  <input
                    type="file"
                    accept=".png,.jpg,.jpeg,.webp,.gif,.tif,.tiff,.pdf"
                    onChange={(event) => {
                      void uploadReservationArtwork(
                        reservation.id,
                        event.target.files?.[0],
                      );
                      event.target.value = "";
                    }}
                  />
                </label>
                <p className="studio-muted">
                  {reservation.artworkPath ? (
                    <>
                      Artwork received ·{" "}
                      <a
                        href={`/api/files/${reservation.artworkPath.split("/").map(encodeURIComponent).join("/")}`}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View original artwork
                      </a>
                    </>
                  ) : (
                    "Awaiting artwork"
                  )}
                </p>
                <label className="studio-check">
                  <input
                    type="checkbox"
                    checked={!!reservation.locked}
                    onChange={(e) =>
                      updateReservation(reservation.id, {
                        locked: e.target.checked,
                      })
                    }
                  />{" "}
                  Keep position
                </label>
              </div>
            ))}
            {!reserved.length && (
              <p className="studio-muted">
                Reserve space before artwork arrives. Dimensions are in points;
                booked ads block final release until resolved.
              </p>
            )}
          </div>
        </section>
        <aside className="studio-panel studio-inspector">
          <button className="btn btn-ghost studio-plan-back" onClick={() => setPlanView("stories")}>
            ← All stories
          </button>
          <h2>{article ? "Story choices" : "Print choices"}</h2>
          {article && placement ? (
            <>
              <h3>{article.title}</h3>
              <p className="studio-muted">
                {
                  (article.content || "").trim().split(/\s+/).filter(Boolean)
                    .length
                }{" "}
                words · {article.displayAuthor}
              </p>
              <label className="studio-check">
                <input
                  type="checkbox"
                  disabled={
                    designerOpen ||
                    !!placement.locked ||
                    placement.pageIds.some(
                      (id) => state.pages.find((p) => p.id === id)?.locked,
                    )
                  }
                  checked={placement.included !== false}
                  onChange={(e) =>
                    updatePlacement(article.id, { included: e.target.checked })
                  }
                />{" "}
                Include in this layout
              </label>
              <label className="studio-check">
                <input
                  type="checkbox"
                  checked={!!placement.locked}
                  onChange={(e) =>
                    updatePlacement(article.id, { locked: e.target.checked })
                  }
                />{" "}
                Keep story placement
              </label>
              <label className="studio-story-rule">
                Planning priority
                <Combobox
                  disabled={!!placement.locked}
                  value={String(placement.priority ?? 0)}
                  onChange={(priority) => updatePlacement(article.id, { priority: Number(priority) })}
                  options={[
                    { value: "-1", label: "Low" },
                    { value: "0", label: "Normal" },
                    { value: "1", label: "High" },
                  ]}
                />
              </label>
              <label className="studio-story-rule">
                Allowed page numbers
                <input
                  disabled={!!placement.locked}
                  placeholder="Any page, or e.g. 2, 3, 4"
                  value={allowedPageDraft}
                  aria-invalid={!!pageRuleError}
                  onChange={(event) => {
                    const text = event.target.value;
                    setAllowedPageDraft(text);
                    const pages = text.trim()
                      ? text.split(",").map((value) => Number(value.trim()))
                      : [];
                    if (
                      pages.some(
                        (value) =>
                          !Number.isInteger(value) ||
                          value < 1 ||
                          value > state.pageBudget,
                      ) ||
                      new Set(pages).size !== pages.length
                    ) {
                      setPageRuleError(
                        `Use distinct page numbers from 1 to ${state.pageBudget}.`,
                      );
                      return;
                    }
                    setPageRuleError("");
                    updatePlacement(article.id, { allowedPages: pages });
                  }}
                />
              </label>
              {pageRuleError && (
                <p className="studio-stale" role="alert">
                  {pageRuleError}
                </p>
              )}
              {placement.stale && (
                <div className="studio-stale">
                  The source changed after this placement was recorded.
                  <button
                    className="btn btn-secondary"
                    disabled={!!placement.locked}
                    onClick={() =>
                      updatePlacement(article.id, {
                        sourceRevision: placement.currentSourceRevision,
                        stale: false,
                      })
                    }
                  >
                    Use current source
                  </button>
                </div>
              )}
              <h3>Print images</h3>
              <p className="studio-muted">
                Choices here belong to this issue layout. Close the designer to
                change images, captions, or credits.
              </p>
              {images.map((image) => {
                const choice = imageChoices.find(
                  (c) => c.attachmentId === image.id,
                );
                return (
                  <div className="studio-image" key={image.id}>
                    <label className="studio-check">
                      <input
                        type="checkbox"
                        disabled={designerOpen || !!placement.locked}
                        checked={!!choice}
                        onChange={(e) =>
                          updatePlacement(article.id, {
                            imageChoices: e.target.checked
                              ? [
                                  ...imageChoices,
                                  {
                                    attachmentId: image.id,
                                    caption: image.caption || "",
                                  },
                                ]
                              : imageChoices.filter(
                                  (c) => c.attachmentId !== image.id,
                                ),
                          })
                        }
                      />
                      {image.originalFileName}
                    </label>
                    {choice && (
                      <>
                        <label>
                          Print caption
                          <textarea
                            rows={2}
                            disabled={designerOpen || !!placement.locked}
                            value={choice.caption ?? image.caption ?? ""}
                            onChange={(e) =>
                              updatePlacement(article.id, {
                                imageChoices: imageChoices.map((c) =>
                                  c.attachmentId === image.id
                                    ? { ...c, caption: e.target.value }
                                    : c,
                                ),
                              })
                            }
                          />
                        </label>
                        <label>
                          Credit
                          <input
                            disabled={designerOpen || !!placement.locked}
                            value={choice.credit ?? ""}
                            onChange={(e) =>
                              updatePlacement(article.id, {
                                imageChoices: imageChoices.map((c) =>
                                  c.attachmentId === image.id
                                    ? { ...c, credit: e.target.value }
                                    : c,
                                ),
                              })
                            }
                          />
                        </label>
                      </>
                    )}
                  </div>
                );
              })}
              {!images.length && (
                <p className="studio-muted">
                  No photographs or graphics attached.
                </p>
              )}
            </>
          ) : (
            <p className="studio-empty">
              Select a story to choose its print images and preserve its
              editorial decisions.
            </p>
          )}
        </aside>
      </fieldset>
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
                        if (blocker.articleId) setSelectedArticle(blocker.articleId);
                        if (blocker.pageNumber) setSelectedPage(blocker.pageNumber);
                        setPlanView(blocker.articleId ? "story" : "map");
                        setTab(blocker.code === "unplaced-story" || blocker.code === "open-page" ? "pages" : "plan");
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
            <label className="studio-artwork-upload">
              Attach edited DesignCraft document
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
          <label className="studio-muted">
            Printer profile JSON (optional for a draft)
            <input
              type="file"
              accept=".json,application/json"
              disabled={busy}
              onChange={(event) =>
                setPrintProfile(event.target.files?.[0] || null)
              }
            />
          </label>
          {printProfile && (
            <p className="studio-muted">Selected: {printProfile.name}</p>
          )}
          <p className="studio-muted">
            Generate the editable DesignCraft document, PDF proof and preflight report for this revision.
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
