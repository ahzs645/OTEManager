import { Combobox } from "~/components/Combobox";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useState, useEffect, useRef } from "react";
import {
  FileText,
  List,
  Columns,
  BookOpen,
  Plus,
  X,
  Banknote,
} from "lucide-react";
import { EmptyState, Button, LoadingSpinner } from "~/components/Layout";
import { STARTER_ARTICLE_LABELS } from "../../shared/article-labels";
import {
  getArticles,
  getIssueById,
  getVolumeById,
  getAuthors,
} from "~/lib/queries";
import {
  getDefaultView,
  createArticle,
  type SavedViewConfig,
} from "~/lib/mutations";
import {
  FilterBar,
  ListView,
  BoardView,
  IssueView,
  SavedViewSelector,
  type ViewMode,
  type SortField,
  type SortOrder,
  type Article,
} from "~/components/articles";

// Search params schema
type ArticlesSearch = {
  status?: string;
  tier?: string;
  label?: string;
  search?: string;
  authorId?: string;
  issueId?: string;
  volumeId?: string;
  page?: number;
  view?: ViewMode;
  volume?: number;
  issue?: number;
  sortBy?: SortField;
  sortOrder?: SortOrder;
  savedViewId?: string; // Track active saved view
};

export const Route = createFileRoute("/articles")({
  component: ArticlesPage,
  staleTime: 30_000,
  gcTime: 5 * 60 * 1000,
  validateSearch: (search: Record<string, unknown>): ArticlesSearch => {
    return {
      status: search.status as string | undefined,
      tier: search.tier as string | undefined,
      label: typeof search.label === "string" ? search.label : undefined,
      search: search.search as string | undefined,
      authorId: search.authorId as string | undefined,
      issueId: search.issueId as string | undefined,
      volumeId: search.volumeId as string | undefined,
      page: Number(search.page) || 1,
      view: (search.view as ViewMode) || "list",
      volume: search.volume ? Number(search.volume) : undefined,
      issue: search.issue ? Number(search.issue) : undefined,
      sortBy: search.sortBy as SortField | undefined,
      sortOrder: search.sortOrder as SortOrder | undefined,
      savedViewId: search.savedViewId as string | undefined,
    };
  },
});

function ArticlesPage() {
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [searchInput, setSearchInput] = useState(search.search || "");
  const [data, setData] = useState<{
    articles: Article[];
    total: number;
    page: number;
    totalPages: number;
    labelOptions: string[];
  }>({ articles: [], total: 0, page: 1, totalPages: 0, labelOptions: [...STARTER_ARTICLE_LABELS] });
  const [isLoading, setIsLoading] = useState(true);
  const [filterInfo, setFilterInfo] = useState<{
    volumeNumber?: number;
    volumeYear?: number | null;
    issueNumber?: number;
    issueTitle?: string | null;
  } | null>(null);
  const [isLoadingDefaultView, setIsLoadingDefaultView] = useState(false);

  // Add Article Modal State
  const [showAddModal, setShowAddModal] = useState(false);
  const [authors, setAuthors] = useState<
    { id: string; givenName: string; surname: string; email: string }[]
  >([]);
  const [isLoadingAuthors, setIsLoadingAuthors] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const articleCreationId = useRef<string | null>(null);
  const [newArticle, setNewArticle] = useState({
    title: "",
    authorId: "",
    authorGivenName: "",
    authorSurname: "",
    authorEmail: "",
    articleTier: "Tier 1 (Basic)",
    prefersAnonymity: false,
    useNewAuthor: false,
  });

  // Load default view when navigating to /articles with no params.
  // Applied at most once per mount — otherwise clearing filters produces a
  // "clean" URL and the default view instantly re-applies itself, making it
  // impossible to see the unfiltered list.
  const defaultViewAttempted = useRef(false);
  useEffect(() => {
    // Skip if already loading or if we have a savedViewId
    if (isLoadingDefaultView || search.savedViewId) return;
    if (defaultViewAttempted.current) return;

    // Check if URL has any meaningful params (user-set filters/sort/specific filters)
    const hasSearchParams =
      search.status ||
      search.tier ||
      search.label ||
      search.search ||
      search.sortBy ||
      search.sortOrder ||
      search.view !== "list" ||
      search.issueId ||
      search.volumeId ||
      search.authorId;

    // Only load default view if URL is "clean" (no filters, no saved view)
    if (!hasSearchParams) {
      defaultViewAttempted.current = true;
      setIsLoadingDefaultView(true);
      getDefaultView()
        .then((result) => {
          if (result.success && result.view) {
            navigate({
              search: {
                page: 1,
                status: result.view.status || undefined,
                tier: result.view.tier || undefined,
                label: result.view.label || undefined,
                search: result.view.search || undefined,
                sortBy: result.view.sortBy as SortField | undefined,
                sortOrder: result.view.sortOrder as SortOrder | undefined,
                view: (result.view.viewMode as ViewMode) || "list",
                savedViewId: result.view.id,
              },
              replace: true,
            });
            if (result.view.search) {
              setSearchInput(result.view.search);
            }
          }
          setIsLoadingDefaultView(false);
        })
        .catch(() => {
          setIsLoadingDefaultView(false);
        });
    }
  }, [
    search.savedViewId,
    search.status,
    search.tier,
    search.label,
    search.search,
    search.sortBy,
    search.sortOrder,
    search.view,
    search.issueId,
    search.volumeId,
    search.authorId,
  ]);

  // Fetch filter info when filtering by volume or issue
  useEffect(() => {
    let cancelled = false;
    if (search.issueId) {
      getIssueById({ data: { id: search.issueId } }).then((result) => {
        if (!cancelled && result.issue) {
          setFilterInfo({
            volumeNumber: result.issue.volume?.volumeNumber,
            volumeYear: result.issue.volume?.year,
            issueNumber: result.issue.issueNumber,
            issueTitle: result.issue.title,
          });
        }
      });
    } else if (search.volumeId) {
      getVolumeById({ data: { id: search.volumeId } }).then((result) => {
        if (!cancelled && result.volume) {
          setFilterInfo({
            volumeNumber: result.volume.volumeNumber,
            volumeYear: result.volume.year,
          });
        }
      });
    } else {
      setFilterInfo(null);
    }
    return () => {
      cancelled = true;
    };
  }, [search.issueId, search.volumeId]);

  // Fetch articles when search params change
  useEffect(() => {
    // Ignore out-of-order responses: without this, a slow earlier request
    // can resolve after a newer one and overwrite it with stale results
    let cancelled = false;
    setIsLoading(true);
    // Board and issue views group everything that matches, so they skip paging
    const showsAll = search.view === "board" || search.view === "issue";
    const params: Record<string, any> = showsAll
      ? { page: 1, limit: 1000 }
      : { page: search.page || 1 };
    if (search.status) params.status = search.status;
    if (search.tier) params.tier = search.tier;
    if (search.label) params.label = search.label;
    if (search.search) params.search = search.search;
    if (search.authorId) params.authorId = search.authorId;
    if (search.issueId) params.issueId = search.issueId;
    if (search.volumeId) params.volumeId = search.volumeId;
    if (search.sortBy) params.sortBy = search.sortBy;
    if (search.sortOrder) params.sortOrder = search.sortOrder;

    getArticles({ data: params })
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setIsLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error("Failed to fetch articles:", err);
        setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [
    search.status,
    search.tier,
    search.label,
    search.search,
    search.authorId,
    search.issueId,
    search.volumeId,
    search.page,
    search.sortBy,
    search.sortOrder,
    search.view,
  ]);

  const { articles, total, page, totalPages, labelOptions } = data;
  const hasFilters = search.status || search.tier || search.label || search.search;
  const viewMode = search.view || "list";
  const sortBy = search.sortBy;
  const sortOrder = search.sortOrder || "desc";

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    navigate({
      search: (prev) => ({
        ...prev,
        search: searchInput || undefined,
        page: 1,
        savedViewId: undefined,
      }),
    });
  };

  const handleFilterChange = (key: string, value: string) => {
    navigate({
      search: (prev) => ({
        ...prev,
        [key]: value || undefined,
        page: 1,
        savedViewId: undefined, // Clear active view on manual filter change
      }),
    });
  };

  const handlePageChange = (newPage: number) => {
    navigate({
      search: (prev) => ({ ...prev, page: newPage }),
    });
  };

  const handleViewChange = (view: ViewMode) => {
    navigate({
      search: (prev) => ({ ...prev, view, page: 1, savedViewId: undefined }),
    });
  };

  const handleSort = (field: SortField) => {
    navigate({
      search: (prev) => ({
        ...prev,
        sortBy: field,
        sortOrder:
          prev.sortBy === field && prev.sortOrder === "asc" ? "desc" : "asc",
        page: 1,
        savedViewId: undefined, // Clear active view on manual sort change
      }),
    });
  };

  const handleSelectView = (config: SavedViewConfig, viewId: string) => {
    navigate({
      search: {
        page: 1,
        status: config.status || undefined,
        tier: config.tier || undefined,
        label: config.label || undefined,
        search: config.search || undefined,
        sortBy: config.sortBy as SortField | undefined,
        sortOrder: config.sortOrder as SortOrder | undefined,
        view: (config.viewMode as ViewMode) || "list",
        savedViewId: viewId,
      },
    });
    if (config.search) {
      setSearchInput(config.search);
    } else {
      setSearchInput("");
    }
  };

  const handleActiveViewChange = (viewId: string | undefined) => {
    navigate({
      search: (prev) => ({ ...prev, savedViewId: viewId }),
    });
  };

  // Build current config for saved views
  const currentConfig: SavedViewConfig = {
    status: search.status,
    tier: search.tier,
    label: search.label,
    search: search.search,
    sortBy: search.sortBy,
    sortOrder: search.sortOrder,
    viewMode: viewMode,
  };

  const clearPublicationFilter = () => {
    navigate({
      search: (prev) => ({
        ...prev,
        issueId: undefined,
        volumeId: undefined,
        page: 1,
      }),
    });
  };

  const handleClearFilters = () => {
    setSearchInput("");
    navigate({ search: { page: 1 } });
  };

  // Load authors when modal opens
  const handleOpenAddModal = async () => {
    articleCreationId.current = crypto.randomUUID();
    setShowAddModal(true);
    setIsLoadingAuthors(true);
    try {
      const result = await getAuthors();
      setAuthors(result.authors || []);
    } catch (error) {
      console.error("Failed to load authors:", error);
    } finally {
      setIsLoadingAuthors(false);
    }
  };

  const handleCloseAddModal = () => {
    setShowAddModal(false);
    setNewArticle({
      title: "",
      authorId: "",
      authorGivenName: "",
      authorSurname: "",
      authorEmail: "",
      articleTier: "Tier 1 (Basic)",
      prefersAnonymity: false,
      useNewAuthor: false,
    });
  };

  const handleCreateArticle = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newArticle.title) {
      alert("Title is required");
      return;
    }
    if (!newArticle.useNewAuthor && !newArticle.authorId) {
      alert("Please select an author or create a new one");
      return;
    }
    if (
      newArticle.useNewAuthor &&
      (!newArticle.authorGivenName ||
        !newArticle.authorSurname ||
        !newArticle.authorEmail)
    ) {
      alert("Please fill in all author fields");
      return;
    }

    setIsCreating(true);
    try {
      const result = await createArticle({
        data: {
          title: newArticle.title,
          issueId: search.issueId,
          creationId: articleCreationId.current || undefined,
          authorId: newArticle.useNewAuthor ? undefined : newArticle.authorId,
          authorGivenName: newArticle.useNewAuthor
            ? newArticle.authorGivenName
            : undefined,
          authorSurname: newArticle.useNewAuthor
            ? newArticle.authorSurname
            : undefined,
          authorEmail: newArticle.useNewAuthor
            ? newArticle.authorEmail
            : undefined,
          articleTier: newArticle.articleTier,
          prefersAnonymity: newArticle.prefersAnonymity,
        },
      });
      if (result.success && result.articleId) {
        handleCloseAddModal();
        // Navigate to the new article
        navigate({
          to: "/article/$articleId",
          params: { articleId: result.articleId },
        });
      } else {
        alert(
          "Failed to create article: " +
            (("error" in result ? result.error : "") || "Unknown error"),
        );
      }
    } catch (error) {
      console.error("Failed to create article:", error);
      alert("Failed to create article");
    } finally {
      setIsCreating(false);
    }
  };

  // Group articles by status for board view
  const articlesByStatus = articles.reduce(
    (acc: Record<string, Article[]>, article) => {
      const status = article.internalStatus || "Draft";
      if (!acc[status]) acc[status] = [];
      acc[status].push(article);
      return acc;
    },
    {},
  );

  // Group articles by volume/issue for issue view
  const articlesByIssue = articles.reduce(
    (
      acc: Record<
        string,
        { articles: Article[]; volumeNumber?: number; issueNumber?: number }
      >,
      article,
    ) => {
      let key: string;
      let volumeNumber: number | undefined;
      let issueNumber: number | undefined;

      if (article.publicationIssue) {
        volumeNumber = article.publicationIssue.volume?.volumeNumber;
        issueNumber = article.publicationIssue.issueNumber;
        key = `vol-${volumeNumber}-issue-${issueNumber}`;
      } else if (article.volume && article.issue) {
        volumeNumber = article.volume;
        issueNumber = article.issue;
        key = `vol-${article.volume}-issue-${article.issue}`;
      } else if (article.volume) {
        volumeNumber = article.volume;
        key = `vol-${article.volume}`;
      } else {
        key = "unassigned";
      }

      if (!acc[key]) {
        acc[key] = { articles: [], volumeNumber, issueNumber };
      }
      acc[key].articles.push(article);
      return acc;
    },
    {},
  );

  // Sort issue keys (newest volume/issue first)
  const sortedIssueKeys = Object.keys(articlesByIssue).sort((a, b) => {
    if (a === "unassigned") return 1;
    if (b === "unassigned") return -1;
    const aData = articlesByIssue[a];
    const bData = articlesByIssue[b];
    if (aData.volumeNumber !== bData.volumeNumber) {
      return (bData.volumeNumber || 0) - (aData.volumeNumber || 0);
    }
    return (bData.issueNumber || 0) - (aData.issueNumber || 0);
  });

  // Build page title based on filters
  const getPageTitle = () => {
    if (filterInfo) {
      if (filterInfo.issueNumber !== undefined) {
        return `Volume ${filterInfo.volumeNumber} · Issue ${filterInfo.issueNumber}${filterInfo.issueTitle ? ` - ${filterInfo.issueTitle}` : ""}`;
      }
      return `Volume ${filterInfo.volumeNumber}${filterInfo.volumeYear ? ` (${filterInfo.volumeYear})` : ""}`;
    }
    return "Articles";
  };

  return (
    <div className="space-y-4">
      {/* Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="page-header" style={{ marginBottom: 0 }}>
          <div
            style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}
          >
            <h1 className="page-title">{getPageTitle()}</h1>
            {filterInfo && (
              <button
                onClick={clearPublicationFilter}
                className="btn btn-ghost btn-sm"
                style={{ color: "var(--fg-muted)" }}
              >
                × Clear
              </button>
            )}
          </div>
          <p className="page-subtitle">
            {isLoading
              ? "Loading..."
              : `${total} ${total === 1 ? "article" : "articles"}${hasFilters ? " matching filters" : ""}`}
          </p>
        </div>

        {/* Add Article Button, Saved Views, and View Mode Toggle */}
        <div className="flex flex-wrap items-center gap-3">
          <Link to="/utilities/source-archive" className="btn btn-secondary btn-sm">
            Original issue archive
          </Link>
          {(search.issueId || search.volumeId) && (
            <Link
              to="/utilities/payment-manager"
              search={{ volumeId: search.volumeId, issueId: search.issueId }}
              className="btn btn-secondary btn-sm"
            >
              <Banknote className="w-4 h-4" />
              Review Payments
            </Link>
          )}
          <Button onClick={handleOpenAddModal} variant="primary" size="sm">
            <Plus className="w-4 h-4" />
            Add Article
          </Button>
          <SavedViewSelector
            currentConfig={currentConfig}
            onSelectView={handleSelectView}
            activeViewId={search.savedViewId}
            onActiveViewChange={handleActiveViewChange}
          />
          <div
            className="flex items-center gap-1 p-1 rounded-lg"
            style={{ background: "var(--bg-subtle)" }}
          >
            <button
              onClick={() => handleViewChange("list")}
              className={`btn !p-2 ${viewMode === "list" ? "btn-secondary" : "btn-ghost"}`}
              title="List View"
            >
              <List className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleViewChange("board")}
              className={`btn !p-2 ${viewMode === "board" ? "btn-secondary" : "btn-ghost"}`}
              title="Board View (by Status)"
            >
              <Columns className="w-4 h-4" />
            </button>
            <button
              onClick={() => handleViewChange("issue")}
              className={`btn !p-2 ${viewMode === "issue" ? "btn-secondary" : "btn-ghost"}`}
              title="Issue View"
            >
              <BookOpen className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Filters Bar */}
      <FilterBar
        searchInput={searchInput}
        onSearchInputChange={setSearchInput}
        onSearchSubmit={handleSearch}
        statusFilter={search.status || ""}
        tierFilter={search.tier || ""}
        labelFilter={search.label || ""}
        labelOptions={labelOptions}
        onFilterChange={handleFilterChange}
        hasFilters={!!hasFilters}
        onClearFilters={handleClearFilters}
      />

      {/* Content based on view mode */}
      {isLoading && articles.length === 0 ? (
        <div
          className="rounded-lg flex items-center justify-center py-16"
          style={{
            background: "var(--bg-surface)",
            border: "0.5px solid var(--border-default)",
          }}
        >
          <LoadingSpinner />
        </div>
      ) : articles.length === 0 ? (
        <div
          className="rounded-lg overflow-hidden"
          style={{
            background: "var(--bg-surface)",
            border: "0.5px solid var(--border-default)",
          }}
        >
          <EmptyState
            icon={FileText}
            title="No articles found"
            description={
              hasFilters
                ? "Try adjusting your filters"
                : "Articles submitted via Microsoft Forms will appear here"
            }
          />
        </div>
      ) : viewMode === "board" ? (
        <BoardView
          articlesByStatus={articlesByStatus}
          statusFilter={search.status}
        />
      ) : viewMode === "issue" ? (
        <IssueView
          articlesByIssue={articlesByIssue}
          sortedIssueKeys={sortedIssueKeys}
        />
      ) : (
        <ListView
          articles={articles}
          total={total}
          page={page}
          totalPages={totalPages}
          sortBy={sortBy}
          sortOrder={sortOrder}
          onSort={handleSort}
          onPageChange={handlePageChange}
        />
      )}

      {/* Add Article Modal */}
      {showAddModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          style={{ background: "rgba(0, 0, 0, 0.5)" }}
          onClick={handleCloseAddModal}
        >
          <div
            className="w-full max-w-lg overflow-y-auto overscroll-contain rounded-lg shadow-xl"
            style={{ background: "var(--bg-surface)", maxHeight: "calc(100dvh - 2rem)" }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="add-article-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div
              className="flex items-center justify-between px-4 py-3"
              style={{ borderBottom: "1px solid var(--border-default)" }}
            >
              <h2
                id="add-article-title"
                className="font-semibold"
                style={{ color: "var(--fg-default)" }}
              >
                Add New Article
              </h2>
              <button
                type="button"
                onClick={handleCloseAddModal}
                className="btn btn-ghost !p-2"
                aria-label="Close add article"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateArticle} className="p-4 space-y-4">
              {search.issueId && (
                <p className="text-sm" style={{ color: "var(--fg-muted)" }}>
                  This article will be assigned to{" "}
                  {filterInfo?.volumeNumber
                    ? `Volume ${filterInfo.volumeNumber}, `
                    : ""}
                  {filterInfo?.issueNumber
                    ? `Issue ${filterInfo.issueNumber}`
                    : "the selected issue"}
                  {filterInfo?.issueTitle ? `: ${filterInfo.issueTitle}` : ""}.
                </p>
              )}
              {/* Title */}
              <div>
                <label
                  className="block text-sm font-medium mb-1"
                  style={{ color: "var(--fg-default)" }}
                >
                  Title <span style={{ color: "var(--status-error)" }}>*</span>
                </label>
                <input
                  type="text"
                  value={newArticle.title}
                  onChange={(e) =>
                    setNewArticle({ ...newArticle, title: e.target.value })
                  }
                  className="input w-full"
                  placeholder="Article title"
                  required
                />
              </div>

              {/* Author Selection */}
              <div>
                <label
                  className="block text-sm font-medium mb-1"
                  style={{ color: "var(--fg-default)" }}
                >
                  Author <span style={{ color: "var(--status-error)" }}>*</span>
                </label>

                <div className="mb-2 flex flex-wrap items-center gap-x-4 gap-y-2">
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={!newArticle.useNewAuthor}
                      onChange={() =>
                        setNewArticle({ ...newArticle, useNewAuthor: false })
                      }
                    />
                    Existing Author
                  </label>
                  <label className="flex items-center gap-2 text-sm cursor-pointer">
                    <input
                      type="radio"
                      checked={newArticle.useNewAuthor}
                      onChange={() =>
                        setNewArticle({ ...newArticle, useNewAuthor: true })
                      }
                    />
                    New Author
                  </label>
                </div>

                {!newArticle.useNewAuthor ? (
                  isLoadingAuthors ? (
                    <div className="flex items-center gap-2 py-2">
                      <LoadingSpinner size="sm" />
                      <span
                        className="text-sm"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        Loading authors...
                      </span>
                    </div>
                  ) : (
                    <Combobox
                      aria-label="Existing author"
                      value={newArticle.authorId}
                      onChange={(authorId) => setNewArticle((article) => ({ ...article, authorId }))}
                      className="w-full"
                      options={[
                        { value: "", label: "Select an author..." },
                        ...authors.map((author) => ({
                          value: author.id,
                          label: `${author.givenName} ${author.surname} (${author.email})`,
                        })),
                      ]}
                    />
                  )
                ) : (
                  <div className="space-y-2">
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        type="text"
                        value={newArticle.authorGivenName}
                        onChange={(e) =>
                          setNewArticle({
                            ...newArticle,
                            authorGivenName: e.target.value,
                          })
                        }
                        className="input"
                        placeholder="First name"
                      />
                      <input
                        type="text"
                        value={newArticle.authorSurname}
                        onChange={(e) =>
                          setNewArticle({
                            ...newArticle,
                            authorSurname: e.target.value,
                          })
                        }
                        className="input"
                        placeholder="Last name"
                      />
                    </div>
                    <input
                      type="email"
                      value={newArticle.authorEmail}
                      onChange={(e) =>
                        setNewArticle({
                          ...newArticle,
                          authorEmail: e.target.value,
                        })
                      }
                      className="input w-full"
                      placeholder="Email address"
                    />
                  </div>
                )}
              </div>

              {/* Tier */}
              <div>
                <label
                  className="block text-sm font-medium mb-1"
                  style={{ color: "var(--fg-default)" }}
                >
                  Article Tier
                </label>
                <Combobox
                  aria-label="Article Tier"
                  value={newArticle.articleTier}
                  onChange={(articleTier) => setNewArticle((article) => ({ ...article, articleTier }))}
                  className="w-full"
                  options={["Tier 1 (Basic)", "Tier 2 (Standard)", "Tier 3 (Advanced)"].map(
                    (tier) => ({ value: tier, label: tier }),
                  )}
                />
              </div>

              {/* Anonymity */}
              <div>
                <label className="flex items-center gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={newArticle.prefersAnonymity}
                    onChange={(e) =>
                      setNewArticle({
                        ...newArticle,
                        prefersAnonymity: e.target.checked,
                      })
                    }
                  />
                  <span
                    className="text-sm"
                    style={{ color: "var(--fg-default)" }}
                  >
                    Author prefers anonymity
                  </span>
                </label>
              </div>

              {/* Actions */}
              <div className="flex flex-wrap justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="secondary"
                  onClick={handleCloseAddModal}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="primary" disabled={isCreating}>
                  {isCreating ? <LoadingSpinner size="sm" /> : "Create Article"}
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
