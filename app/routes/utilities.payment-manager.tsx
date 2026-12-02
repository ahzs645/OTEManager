import { createFileRoute, Link } from "@tanstack/react-router";
import { useState, useEffect, useCallback, useRef } from "react";
import { z } from "zod";
import {
  ChevronLeft,
  ChevronRight,
  DollarSign,
  Search,
  ExternalLink,
  Mail,
  Banknote,
  Check,
  RefreshCw,
  Calculator,
  AlertCircle,
  CheckCircle,
  User,
  BookOpen,
  SkipForward,
  List,
  Play,
} from "lucide-react";
import { createServerFn } from "@tanstack/react-start";
import { LoadingSpinner, Button, formatDate } from "~/components/Layout";
import {
  formatCents,
  isAuthorEligibleForPayment,
} from "~/lib/payment-calculator";
import { PaymentExportPanel } from "~/components/PaymentExportPanel";
import {
  calculateArticlePayment,
  setManualPayment,
  markPaymentComplete,
  updateArticleBonusFlags,
  updateArticleTier,
} from "~/lib/mutations";
import { getPaymentRateConfig, getVolumes } from "~/lib/queries";

// Types for unpaid article data
type UnpaidArticle = {
  id: string;
  title: string;
  internalStatus: string;
  updatedAt: string;
  articleTier: string;
  paymentStatus: boolean;
  paymentAmount: number | null;
  paymentIsManual: boolean;
  paymentRateSnapshot: string | null;
  paidAt: string | null;
  hasResearchBonus: boolean | null;
  hasTimeSensitiveBonus: boolean | null;
  hasMultimediaBonus: boolean | null;
  hasProfessionalPhotos: boolean | null;
  hasProfessionalGraphics: boolean | null;
  author: {
    id: string;
    givenName: string;
    surname: string;
    email: string;
    authorType: string | null;
    autoDepositAvailable: boolean | null;
    etransferEmail: string | null;
  };
  issue: {
    id: string;
    issueNumber: number;
    title: string | null;
    volume: {
      id: string;
      volumeNumber: number;
    };
  } | null;
  volume: number | null;
  issueNumber: number | null;
  hasMultimediaTypes: boolean;
};

// Rate config type
interface RateConfig {
  tier1Rate: number;
  tier2Rate: number;
  tier3Rate: number;
  researchBonus: number;
  multimediaBonus: number;
  timeSensitiveBonus: number;
  professionalPhotoBonus: number;
  professionalGraphicBonus: number;
}

const DEFAULT_RATES: RateConfig = {
  tier1Rate: 2000,
  tier2Rate: 3500,
  tier3Rate: 5000,
  researchBonus: 1000,
  multimediaBonus: 500,
  timeSensitiveBonus: 500,
  professionalPhotoBonus: 1500,
  professionalGraphicBonus: 1500,
};

const paymentSearchSchema = z.object({
  volumeId: z.string().optional(),
  issueId: z.string().optional(),
});
type PaymentSearch = z.infer<typeof paymentSearchSchema>;
type PaymentVolume = Awaited<ReturnType<typeof getVolumes>>["volumes"][number];

const getUnpaidArticlesPage = createServerFn({ method: "GET" })
  .inputValidator(
    paymentSearchSchema.extend({ cursor: z.string().nullable().optional() }),
  )
  .handler(async ({ data }) => {
    const { query } = await import("../../server/convex");
    return query("getUnpaidArticlesPage", data);
  });

const getPayablesExport = createServerFn({ method: "POST" })
  .inputValidator(paymentSearchSchema.extend({ key: z.string().min(1).max(512) }))
  .handler(async ({ data }) => {
    const { setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseHeader("Cache-Control", "no-store");
    return (await import("../../server/payables-export")).exportPayables(data);
  });

function PayablesHistoryExport({ scope }: { scope: PaymentSearch }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  return <details className="rounded-lg border p-4 mb-4">
    <summary className="cursor-pointer font-medium">Export paid and unpaid articles</summary>
    <p className="text-sm my-2">Download a Societyer file for the selected volume and issue. It includes bank references saved for paid articles.</p>
    <form className="flex flex-wrap items-end gap-3" onSubmit={async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const key = String(new FormData(form).get("key") ?? "");
      form.reset();
      setBusy(true);
      setMessage("");
      try {
        const result = await getPayablesExport({ data: { ...scope, key } });
        if (!result.articles.length) { setMessage("No payable articles in this selection."); return; }
        const url = URL.createObjectURL(new Blob([JSON.stringify(result)], { type: "application/json" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = `ote-payables-${new Date().toISOString().slice(0, 10)}.json`;
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
        setMessage(`Exported ${result.articles.length} articles.`);
      } catch (err) {
        setMessage(err instanceof Error ? err.message : "Could not export articles.");
      } finally {
        setBusy(false);
      }
    }}>
      <label className="text-sm">Export access key
        <input className="input mt-1 block" name="key" type="password" autoComplete="off" maxLength={512} required />
      </label>
      <button className="btn btn-secondary" type="submit" disabled={busy}>{busy ? "Exporting…" : "Download for Societyer"}</button>
    </form>
    {message && <p className="text-sm mt-2" role="status">{message}</p>}
  </details>;
}

async function fetchUnpaidArticles(
  scope: PaymentSearch,
): Promise<UnpaidArticle[]> {
  const articles: UnpaidArticle[] = [];
  let cursor: string | null = null;
  while (true) {
    const page: Awaited<ReturnType<typeof getUnpaidArticlesPage>> =
      await getUnpaidArticlesPage({ data: { ...scope, cursor } });
    articles.push(...page.articles);
    if (page.isDone) break;
    cursor = page.continueCursor;
  }
  return articles.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export const Route = createFileRoute("/utilities/payment-manager")({
  component: PaymentManagerPage,
  validateSearch: paymentSearchSchema,
});

function getIssueLabel(article: UnpaidArticle) {
  if (article.issue) {
    const issueLabel = article.issue.title
      ? `Issue ${article.issue.issueNumber} — ${article.issue.title}`
      : `Issue ${article.issue.issueNumber}`;
    return `Volume ${article.issue.volume.volumeNumber} / ${issueLabel}`;
  } else if (article.volume && article.issueNumber) {
    return `Volume ${article.volume} / Issue ${article.issueNumber}`;
  }
  return "Unassigned";
}

function PaymentManagerPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [isLoading, setIsLoading] = useState(true);
  const [articles, setArticles] = useState<UnpaidArticle[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [filter, setFilter] = useState("");
  const [rateConfig, setRateConfig] = useState<RateConfig>(DEFAULT_RATES);
  const [reviewMode, setReviewMode] = useState(false);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [paidCount, setPaidCount] = useState(0);
  const [volumes, setVolumes] = useState<PaymentVolume[]>([]);
  const [isLoadingPublications, setIsLoadingPublications] = useState(true);
  const loadVersion = useRef(0);

  const selectedVolume = search.volumeId
    ? volumes.find((v) => v.id === search.volumeId)
    : volumes.find((v) => v.issues.some((i) => i.id === search.issueId));
  const selectedIssue = selectedVolume?.issues.find(
    (i) => i.id === search.issueId,
  );
  const scopeLabel = selectedVolume
    ? `Volume ${selectedVolume.volumeNumber}${selectedIssue ? ` / Issue ${selectedIssue.issueNumber}${selectedIssue.title ? ` — ${selectedIssue.title}` : ""}` : " / All issues"}`
    : "All volumes and issues";

  const loadArticles = useCallback(async () => {
    const version = ++loadVersion.current;
    setIsLoading(true);
    setError(null);
    try {
      const result = await fetchUnpaidArticles({
        volumeId: search.volumeId,
        issueId: search.issueId,
      });
      if (version === loadVersion.current) setArticles(result);
    } catch (err) {
      if (version === loadVersion.current) {
        setArticles([]);
        setError(
          err instanceof Error ? err.message : "Failed to load articles",
        );
      }
    } finally {
      if (version === loadVersion.current) setIsLoading(false);
    }
  }, [search.volumeId, search.issueId]);

  useEffect(() => {
    setReviewMode(false);
    setCurrentIndex(0);
    setPaidCount(0);
    loadArticles();
    return () => {
      loadVersion.current++;
    };
  }, [loadArticles]);

  useEffect(() => {
    let cancelled = false;
    Promise.all([getVolumes(), getPaymentRateConfig()])
      .then(([publications, rates]) => {
        if (cancelled) return;
        setVolumes(publications.volumes);
        setRateConfig(rates.config);
      })
      .catch((err) => {
        if (!cancelled)
          setError(
            err instanceof Error
              ? err.message
              : "Failed to load payment settings",
          );
      })
      .finally(() => {
        if (!cancelled) setIsLoadingPublications(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleScopeChange = (scope: PaymentSearch) => {
    setFilter("");
    navigate({ search: scope });
  };

  // Apply filter to get working list (exclude ineligible authors)
  const filteredArticles = articles.filter((a) => {
    // Hide Faculty/Staff — they are not eligible for payment
    if (!isAuthorEligibleForPayment(a.author.authorType)) return false;
    if (!filter) return true;
    const searchLower = filter.toLowerCase();
    const issueLabel = getIssueLabel(a).toLowerCase();
    return (
      a.title.toLowerCase().includes(searchLower) ||
      a.author.givenName.toLowerCase().includes(searchLower) ||
      a.author.surname.toLowerCase().includes(searchLower) ||
      a.author.email.toLowerCase().includes(searchLower) ||
      issueLabel.includes(searchLower)
    );
  });

  const totalPayment = filteredArticles.reduce(
    (sum, a) => sum + (a.paymentAmount || 0),
    0,
  );

  const showSuccess = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 3000);
  };

  const handleStartReview = () => {
    setReviewMode(true);
    setCurrentIndex(0);
    setPaidCount(0);
  };

  const handleExitReview = () => {
    setReviewMode(false);
    loadArticles();
  };

  const handleMarkPaidAndNext = async () => {
    // This is called from the ArticleReviewCard after marking paid
    setPaidCount((c) => c + 1);
    // Remove the paid article from list and stay at same index (next article slides in)
    const paidId = filteredArticles[currentIndex]?.id;
    setArticles((prev) => prev.filter((a) => a.id !== paidId));
    await loadArticles();
    // If we're past the end, wrap or finish
    if (currentIndex >= filteredArticles.length - 1) {
      setCurrentIndex(0);
    }
  };

  const handleSkip = () => {
    if (currentIndex < filteredArticles.length - 1) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handlePrevious = () => {
    if (currentIndex > 0) {
      setCurrentIndex(currentIndex - 1);
    }
  };

  // Keyboard navigation in review mode
  useEffect(() => {
    if (!reviewMode) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLSelectElement
      )
        return;
      if (e.key === "ArrowRight" || e.key === "n") handleSkip();
      if (e.key === "ArrowLeft" || e.key === "p") handlePrevious();
      if (e.key === "Escape") handleExitReview();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [reviewMode, currentIndex, filteredArticles.length]);

  useEffect(() => {
    setCurrentIndex((index) =>
      Math.max(0, Math.min(index, filteredArticles.length - 1)),
    );
  }, [filteredArticles.length]);

  return (
    <div className="page-container">
      {/* Header */}
      <div style={{ marginBottom: "1.5rem" }}>
        {reviewMode ? (
          <button
            onClick={handleExitReview}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.25rem",
              fontSize: "0.8125rem",
              color: "var(--fg-muted)",
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 0,
              marginBottom: "0.75rem",
            }}
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Overview
          </button>
        ) : (
          <Link
            to="/utilities"
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.25rem",
              fontSize: "0.8125rem",
              color: "var(--fg-muted)",
              textDecoration: "none",
              marginBottom: "0.75rem",
            }}
          >
            <ChevronLeft className="w-4 h-4" />
            Back to Utilities
          </Link>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: "0.75rem" }}>
          <div
            style={{
              width: "40px",
              height: "40px",
              borderRadius: "10px",
              background: "var(--bg-subtle)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
            }}
          >
            <Banknote
              className="w-5 h-5"
              style={{ color: "var(--fg-muted)" }}
            />
          </div>
          <div>
            <h1
              style={{
                fontSize: "1.25rem",
                fontWeight: 600,
                color: "var(--fg-default)",
                margin: 0,
                letterSpacing: "-0.02em",
              }}
            >
              Payment Manager
            </h1>
            <p
              style={{
                fontSize: "0.875rem",
                color: "var(--fg-muted)",
                margin: "0.25rem 0 0 0",
              }}
            >
              {reviewMode
                ? filteredArticles.length
                  ? `Reviewing article ${currentIndex + 1} of ${filteredArticles.length}`
                  : "Review complete"
                : "Review unpaid articles from approval through publication"}
            </p>
          </div>
        </div>
      </div>

      <div
        className="rounded-lg p-4 mb-4"
        style={{
          background: "var(--bg-surface)",
          border: "0.5px solid var(--border-default)",
        }}
      >
        {reviewMode ? (
          <p className="text-sm" style={{ color: "var(--fg-muted)" }}>
            {scopeLabel}
          </p>
        ) : (
          <div className="flex flex-wrap items-end gap-3">
            <div>
              <label htmlFor="payment-volume" className="block text-sm mb-1">
                Volume
              </label>
              <select
                id="payment-volume"
                className="select-trigger"
                value={selectedVolume?.id || search.volumeId || ""}
                disabled={isLoadingPublications}
                onChange={(e) =>
                  handleScopeChange({ volumeId: e.target.value || undefined })
                }
              >
                <option value="">All volumes</option>
                {volumes.map((volume) => (
                  <option key={volume.id} value={volume.id}>
                    Volume {volume.volumeNumber}
                    {volume.year ? ` (${volume.year})` : ""}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="payment-issue" className="block text-sm mb-1">
                Issue
              </label>
              <select
                id="payment-issue"
                className="select-trigger"
                value={search.issueId || ""}
                disabled={isLoadingPublications || !selectedVolume}
                onChange={(e) =>
                  handleScopeChange({
                    volumeId: selectedVolume?.id,
                    issueId: e.target.value || undefined,
                  })
                }
              >
                <option value="">All issues</option>
                {selectedVolume?.issues.map((issue) => (
                  <option key={issue.id} value={issue.id}>
                    Issue {issue.issueNumber}
                    {issue.title ? ` — ${issue.title}` : ""}
                  </option>
                ))}
              </select>
            </div>
            {(search.volumeId || search.issueId) && (
              <button
                className="btn btn-ghost"
                onClick={() => handleScopeChange({})}
              >
                Clear publication filters
              </button>
            )}
          </div>
        )}
        <p className="text-xs mt-3" style={{ color: "var(--fg-muted)" }}>
          Includes Approved, In Editing, Ready for Publication, and Published
          articles. Paid articles and Faculty/Staff contributions are excluded.
        </p>
      </div>

      {/* Success/Error Messages */}
      {successMessage && (
        <div
          style={{
            padding: "0.75rem 1rem",
            background: "rgba(34, 197, 94, 0.05)",
            border: "0.5px solid rgba(34, 197, 94, 0.2)",
            borderRadius: "6px",
            marginBottom: "1rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "0.875rem",
            color: "var(--status-success)",
          }}
        >
          <CheckCircle className="w-4 h-4" />
          {successMessage}
        </div>
      )}
      {error && (
        <div
          style={{
            padding: "0.75rem 1rem",
            background: "rgba(239, 68, 68, 0.05)",
            border: "0.5px solid rgba(239, 68, 68, 0.2)",
            borderRadius: "6px",
            marginBottom: "1rem",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
            fontSize: "0.875rem",
            color: "var(--status-error)",
          }}
        >
          <AlertCircle className="w-4 h-4" />
          {error}
        </div>
      )}

      {!reviewMode && <PayablesHistoryExport scope={search} key={`${search.volumeId ?? ""}:${search.issueId ?? ""}`} />}
      {!isLoading && !reviewMode && !error && (
        <PaymentExportPanel
          key={`${search.volumeId || ""}:${search.issueId || ""}:${filter}`}
          getLiveArticles={() => fetchUnpaidArticles({})}
          getFreshArticles={async () => {
            const version = loadVersion.current;
            const fresh = await fetchUnpaidArticles({
              volumeId: search.volumeId,
              issueId: search.issueId,
            });
            if (version !== loadVersion.current)
              throw new Error(
                "Publication selection changed; preview the export again.",
              );
            setArticles(fresh);
            const searchLower = filter.toLowerCase();
            return fresh.filter(
              (a) =>
                isAuthorEligibleForPayment(a.author.authorType) &&
                (!searchLower ||
                  [
                    a.title,
                    a.author.givenName,
                    a.author.surname,
                    a.author.email,
                    getIssueLabel(a),
                  ].some((value) => value.toLowerCase().includes(searchLower))),
            );
          }}
        />
      )}

      {isLoading ? (
        <div
          style={{
            background: "var(--bg-surface)",
            border: "0.5px solid var(--border-default)",
            borderRadius: "8px",
            padding: "3rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: "0.75rem",
            color: "var(--fg-muted)",
          }}
        >
          <LoadingSpinner size="md" />
          <span>Loading unpaid articles...</span>
        </div>
      ) : reviewMode ? (
        /* ======================== REVIEW MODE ======================== */
        <ReviewModeView
          articles={filteredArticles}
          currentIndex={currentIndex}
          rateConfig={rateConfig}
          paidCount={paidCount}
          onNext={handleSkip}
          onPrevious={handlePrevious}
          onMarkPaidAndNext={handleMarkPaidAndNext}
          onExit={handleExitReview}
          showSuccess={showSuccess}
        />
      ) : (
        /* ======================== OVERVIEW MODE ======================== */
        <OverviewMode
          filteredArticles={filteredArticles}
          totalPayment={totalPayment}
          filter={filter}
          onFilterChange={setFilter}
          onRefresh={loadArticles}
          onStartReview={handleStartReview}
          hasError={!!error}
        />
      )}
    </div>
  );
}

/* ============================================================================
   REVIEW MODE - Step through articles one by one
   ============================================================================ */

function ReviewModeView({
  articles,
  currentIndex,
  rateConfig,
  paidCount,
  onNext,
  onPrevious,
  onMarkPaidAndNext,
  onExit,
  showSuccess,
}: {
  articles: UnpaidArticle[];
  currentIndex: number;
  rateConfig: RateConfig;
  paidCount: number;
  onNext: () => void;
  onPrevious: () => void;
  onMarkPaidAndNext: () => Promise<void>;
  onExit: () => void;
  showSuccess: (msg: string) => void;
}) {
  const article = articles[currentIndex];
  const isFirst = currentIndex === 0;
  const isLast = currentIndex === articles.length - 1;

  if (!article) {
    return (
      <div
        style={{
          background: "var(--bg-surface)",
          border: "0.5px solid var(--border-default)",
          borderRadius: "8px",
          padding: "3rem",
          textAlign: "center",
        }}
      >
        <CheckCircle
          className="w-12 h-12"
          style={{ color: "var(--status-success)", margin: "0 auto 1rem" }}
        />
        <div
          style={{
            fontSize: "1rem",
            fontWeight: 500,
            color: "var(--fg-default)",
            marginBottom: "0.5rem",
          }}
        >
          Review Complete!
        </div>
        <div
          style={{
            fontSize: "0.875rem",
            color: "var(--fg-muted)",
            marginBottom: "1rem",
          }}
        >
          {paidCount > 0
            ? `You marked ${paidCount} article${paidCount !== 1 ? "s" : ""} as paid.`
            : "No articles were marked as paid."}
        </div>
        <button
          onClick={onExit}
          className="btn btn-primary"
          style={{ padding: "0.5rem 1.5rem" }}
        >
          Back to Overview
        </button>
      </div>
    );
  }

  // Progress bar
  const progressPercent = ((currentIndex + 1) / articles.length) * 100;

  return (
    <div>
      {/* Progress Bar */}
      <div
        style={{
          marginBottom: "1rem",
          display: "flex",
          alignItems: "center",
          gap: "0.75rem",
        }}
      >
        <div
          style={{
            flex: 1,
            height: "4px",
            background: "var(--bg-subtle)",
            borderRadius: "2px",
            overflow: "hidden",
          }}
        >
          <div
            style={{
              width: `${progressPercent}%`,
              height: "100%",
              background: "var(--accent)",
              borderRadius: "2px",
              transition: "width 0.3s ease",
            }}
          />
        </div>
        <span
          style={{
            fontSize: "0.75rem",
            color: "var(--fg-muted)",
            whiteSpace: "nowrap",
          }}
        >
          {currentIndex + 1} / {articles.length}
        </span>
        {paidCount > 0 && (
          <span
            style={{
              fontSize: "0.75rem",
              color: "var(--status-success)",
              whiteSpace: "nowrap",
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
            }}
          >
            <Check className="w-3 h-3" />
            {paidCount} paid
          </span>
        )}
      </div>

      {/* Article Card */}
      <ArticleReviewCard
        key={article.id}
        article={article}
        rateConfig={rateConfig}
        onMarkPaidAndNext={async () => {
          showSuccess(`Marked "${article.title}" as paid`);
          await onMarkPaidAndNext();
        }}
        showSuccess={showSuccess}
      />

      {/* Navigation */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginTop: "1rem",
          gap: "0.75rem",
        }}
      >
        <button
          onClick={onPrevious}
          disabled={isFirst}
          className="btn btn-secondary"
          style={{
            padding: "0.5rem 1rem",
            fontSize: "0.8125rem",
            gap: "0.375rem",
            opacity: isFirst ? 0.4 : 1,
          }}
        >
          <ChevronLeft className="w-4 h-4" />
          Previous
        </button>

        <span style={{ fontSize: "0.75rem", color: "var(--fg-faint)" }}>
          Arrow keys or N/P to navigate, Esc to exit
        </span>

        <button
          onClick={onNext}
          disabled={isLast}
          className="btn btn-secondary"
          style={{
            padding: "0.5rem 1rem",
            fontSize: "0.8125rem",
            gap: "0.375rem",
            opacity: isLast ? 0.4 : 1,
          }}
        >
          Skip
          <SkipForward className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}

/* ============================================================================
   ARTICLE REVIEW CARD - Full payment detail for one article
   ============================================================================ */

function ArticleReviewCard({
  article,
  rateConfig,
  onMarkPaidAndNext,
  showSuccess,
}: {
  article: UnpaidArticle;
  rateConfig: RateConfig;
  onMarkPaidAndNext: () => Promise<void>;
  showSuccess: (msg: string) => void;
}) {
  const [isRecalculating, setIsRecalculating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [showManualInput, setShowManualInput] = useState(false);
  const [manualAmount, setManualAmount] = useState("");
  const [isSavingManual, setIsSavingManual] = useState(false);
  const [isMarkingPaid, setIsMarkingPaid] = useState(false);
  const [localPaymentAmount, setLocalPaymentAmount] = useState(
    article.paymentAmount,
  );
  // Optimistic tier so the dropdown and base-rate label reflect a tier
  // change immediately (the articles list itself is not refetched)
  const [localTier, setLocalTier] = useState(article.articleTier);
  const [localBreakdown, setLocalBreakdown] = useState(() => {
    try {
      return article.paymentRateSnapshot
        ? JSON.parse(article.paymentRateSnapshot)
        : null;
    } catch {
      return null;
    }
  });

  // Reset state when article changes
  useEffect(() => {
    setActionError(null);
    setLocalPaymentAmount(article.paymentAmount);
    setLocalTier(article.articleTier);
    setShowManualInput(false);
    setManualAmount("");
    try {
      setLocalBreakdown(
        article.paymentRateSnapshot
          ? JSON.parse(article.paymentRateSnapshot)
          : null,
      );
    } catch {
      setLocalBreakdown(null);
    }
  }, [article.id]);

  const isEligibleForPayment = !["Faculty", "Staff"].includes(
    article.author.authorType || "",
  );
  const issueLabel = getIssueLabel(article);

  const getTierBaseRate = () => {
    switch (localTier) {
      case "Tier 1 (Basic)":
        return rateConfig.tier1Rate;
      case "Tier 2 (Standard)":
        return rateConfig.tier2Rate;
      case "Tier 3 (Advanced)":
        return rateConfig.tier3Rate;
      default:
        return rateConfig.tier1Rate;
    }
  };

  const handleRecalculate = async () => {
    setIsRecalculating(true);
    setActionError(null);
    try {
      const result = await calculateArticlePayment({
        data: { articleId: article.id, recalculate: true },
      });
      if (!result.success) throw new Error(result.error);
      if (result.calculation) {
        setLocalBreakdown(result.calculation);
        setLocalPaymentAmount(result.calculation.totalAmount);
      }
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to recalculate",
      );
    } finally {
      setIsRecalculating(false);
    }
  };

  const handleSaveManual = async () => {
    const amount = parseFloat(manualAmount);
    if (isNaN(amount) || amount < 0) return;
    setIsSavingManual(true);
    setActionError(null);
    try {
      const result = await setManualPayment({
        data: { articleId: article.id, amount: Math.round(amount * 100) },
      });
      if (!result.success) throw new Error(result.error);
      setLocalPaymentAmount(Math.round(amount * 100));
      setShowManualInput(false);
      setManualAmount("");
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to set manual payment",
      );
    } finally {
      setIsSavingManual(false);
    }
  };

  const handleMarkAsPaidAndNext = async () => {
    if (!localPaymentAmount) return;
    setIsMarkingPaid(true);
    setActionError(null);
    try {
      const result = await markPaymentComplete({
        data: { articleId: article.id, amount: localPaymentAmount },
      });
      if (!result.success) throw new Error(result.error);
      await onMarkPaidAndNext();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Failed to mark as paid",
      );
    } finally {
      setIsMarkingPaid(false);
    }
  };

  const breakdown = localBreakdown;

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        border: "0.5px solid var(--border-default)",
        borderRadius: "8px",
        overflow: "hidden",
      }}
    >
      {/* Issue/Volume Banner */}
      <div
        style={{
          padding: "0.625rem 1.25rem",
          background: "var(--bg-subtle)",
          borderBottom: "0.5px solid var(--border-subtle)",
          display: "flex",
          alignItems: "center",
          gap: "0.5rem",
        }}
      >
        <BookOpen className="w-4 h-4" style={{ color: "var(--fg-muted)" }} />
        <span
          style={{
            fontSize: "0.8125rem",
            fontWeight: 500,
            color: "var(--fg-default)",
          }}
        >
          {issueLabel}
        </span>
      </div>

      <div style={{ padding: "1.5rem" }}>
        {actionError && (
          <p
            role="alert"
            style={{ color: "var(--status-error)", marginBottom: "1rem" }}
          >
            {actionError}
          </p>
        )}
        {/* Article Title + Link */}
        <div
          style={{
            display: "flex",
            alignItems: "flex-start",
            gap: "0.75rem",
            marginBottom: "1.25rem",
          }}
        >
          <div style={{ flex: 1 }}>
            <h2
              style={{
                fontSize: "1.125rem",
                fontWeight: 600,
                color: "var(--fg-default)",
                margin: 0,
              }}
            >
              {article.title}
            </h2>
            <span
              style={{
                display: "inline-block",
                marginTop: "0.375rem",
                fontSize: "0.75rem",
                padding: "0.125rem 0.5rem",
                borderRadius: "4px",
                background: "var(--bg-subtle)",
                color: "var(--fg-muted)",
              }}
            >
              {article.articleTier}
            </span>
          </div>
          <Link
            to="/article/$articleId"
            params={{ articleId: article.id }}
            style={{
              fontSize: "0.8125rem",
              color: "var(--accent)",
              textDecoration: "none",
              display: "flex",
              alignItems: "center",
              gap: "0.25rem",
              whiteSpace: "nowrap",
              flexShrink: 0,
            }}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            View Article
          </Link>
        </div>

        {/* Author Details */}
        <div
          style={{
            display: "flex",
            gap: "2rem",
            marginBottom: "1.25rem",
            paddingBottom: "1rem",
            borderBottom: "0.5px solid var(--border-subtle)",
            flexWrap: "wrap",
          }}
        >
          <div>
            <div
              style={{
                fontSize: "0.6875rem",
                color: "var(--fg-muted)",
                marginBottom: "0.25rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Author
            </div>
            <div
              style={{
                fontSize: "0.875rem",
                fontWeight: 500,
                color: "var(--fg-default)",
                display: "flex",
                alignItems: "center",
                gap: "0.375rem",
              }}
            >
              <User
                className="w-3.5 h-3.5"
                style={{ color: "var(--fg-muted)" }}
              />
              {article.author.givenName} {article.author.surname}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: "0.6875rem",
                color: "var(--fg-muted)",
                marginBottom: "0.25rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Email
            </div>
            <div
              style={{
                fontSize: "0.875rem",
                color: "var(--fg-default)",
                display: "flex",
                alignItems: "center",
                gap: "0.375rem",
              }}
            >
              <Mail
                className="w-3.5 h-3.5"
                style={{ color: "var(--fg-muted)" }}
              />
              {article.author.email}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: "0.6875rem",
                color: "var(--fg-muted)",
                marginBottom: "0.25rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Auto-Deposit
            </div>
            <div
              style={{
                fontSize: "0.875rem",
                display: "flex",
                alignItems: "center",
                gap: "0.375rem",
              }}
            >
              {article.author.autoDepositAvailable &&
              article.author.etransferEmail ? (
                <>
                  <Banknote
                    className="w-3.5 h-3.5"
                    style={{ color: "var(--status-success)" }}
                  />
                  <span
                    style={{ color: "var(--status-success)", fontWeight: 500 }}
                  >
                    {article.author.etransferEmail}
                  </span>
                </>
              ) : (
                <span style={{ color: "var(--fg-faint)" }}>Not available</span>
              )}
            </div>
          </div>
          <div>
            <div
              style={{
                fontSize: "0.6875rem",
                color: "var(--fg-muted)",
                marginBottom: "0.25rem",
                textTransform: "uppercase",
                letterSpacing: "0.05em",
              }}
            >
              Author Type
            </div>
            <div style={{ fontSize: "0.875rem", color: "var(--fg-default)" }}>
              {article.author.authorType || "—"}
            </div>
          </div>
        </div>

        {/* Not Eligible Warning */}
        {!isEligibleForPayment && (
          <div
            className="flex items-start gap-3 p-3 rounded-lg"
            style={{
              background: "var(--status-warning-bg)",
              marginBottom: "1rem",
            }}
          >
            <AlertCircle
              className="w-4 h-4 mt-0.5 flex-shrink-0"
              style={{ color: "var(--status-warning)" }}
            />
            <div>
              <p
                className="text-sm font-medium"
                style={{ color: "var(--status-warning)" }}
              >
                Not Eligible for Payment
              </p>
              <p
                className="text-xs mt-0.5"
                style={{ color: "var(--fg-muted)" }}
              >
                {article.author.authorType} members are not eligible for article
                payment
              </p>
            </div>
          </div>
        )}

        {/* Payment Section */}
        <div className="space-y-4">
          {/* Payment Amount Display */}
          <div className="flex items-center gap-3">
            <div className="icon-container">
              <DollarSign className="w-4 h-4" />
            </div>
            <div>
              <p
                className="text-sm font-medium"
                style={{ color: "var(--fg-default)" }}
              >
                {localPaymentAmount
                  ? formatCents(localPaymentAmount)
                  : "Not set"}
              </p>
              <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                {article.paymentIsManual ? "Manual" : "Calculated"}
              </p>
            </div>
          </div>

          {/* Payment Breakdown */}
          {breakdown && !article.paymentIsManual && (
            <div
              className="p-3 rounded-lg text-sm space-y-2"
              style={{ background: "var(--bg-subtle)" }}
            >
              <div className="flex justify-between">
                <span style={{ color: "var(--fg-muted)" }}>
                  {breakdown.tierName}
                </span>
                <span style={{ color: "var(--fg-default)" }}>
                  {formatCents(breakdown.tierRate)}
                </span>
              </div>
              {breakdown.bonuses?.map(
                (bonus: { type: string; amount: number }, idx: number) => (
                  <div key={idx} className="flex justify-between">
                    <span style={{ color: "var(--fg-muted)" }}>
                      + {bonus.type}
                    </span>
                    <span style={{ color: "var(--fg-default)" }}>
                      {formatCents(bonus.amount)}
                    </span>
                  </div>
                ),
              )}
              <div
                className="flex justify-between pt-2 mt-2 font-medium"
                style={{ borderTop: "1px solid var(--border-default)" }}
              >
                <span style={{ color: "var(--fg-default)" }}>Total</span>
                <span style={{ color: "var(--accent)" }}>
                  {formatCents(breakdown.totalAmount)}
                </span>
              </div>
            </div>
          )}

          {/* Tier & Bonuses */}
          <div className="space-y-2">
            <p
              className="text-xs font-medium"
              style={{ color: "var(--fg-muted)" }}
            >
              Tier & Bonuses
            </p>

            {/* Tier Selector */}
            <div
              className="flex items-center justify-between p-2 rounded"
              style={{ background: "var(--bg-subtle)" }}
            >
              <div>
                <p className="text-sm" style={{ color: "var(--fg-default)" }}>
                  Article Tier
                </p>
                <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  Base rate: {formatCents(getTierBaseRate())}
                </p>
              </div>
              <select
                value={localTier ?? "Tier 1 (Basic)"}
                onChange={async (e) => {
                  const previousTier = localTier;
                  const newTier = e.target.value;
                  setLocalTier(newTier);
                  try {
                    setActionError(null);
                    const result = await updateArticleTier({
                      data: { articleId: article.id, tier: newTier },
                    });
                    if (!result.success) throw new Error(result.error);
                    handleRecalculate();
                  } catch (err) {
                    setActionError(
                      err instanceof Error
                        ? err.message
                        : "Failed to update tier",
                    );
                    setLocalTier(previousTier);
                  }
                }}
                className="text-xs px-2 py-1 rounded appearance-none pr-6"
                style={{
                  background: "var(--bg-surface)",
                  border: "1px solid var(--border-default)",
                  color: "var(--fg-default)",
                  cursor: "pointer",
                }}
              >
                <option value="Tier 1 (Basic)">Tier 1 (Basic)</option>
                <option value="Tier 2 (Standard)">Tier 2 (Standard)</option>
                <option value="Tier 3 (Advanced)">Tier 3 (Advanced)</option>
              </select>
            </div>

            <InlineBonusToggle
              articleId={article.id}
              label="Multimedia Bonus"
              description={`Original photos, graphics, or video (+${formatCents(rateConfig.multimediaBonus)})`}
              field="hasMultimediaBonus"
              isActive={
                article.hasMultimediaBonus !== null
                  ? article.hasMultimediaBonus
                  : article.hasMultimediaTypes
              }
              onToggle={handleRecalculate}
            />
            <InlineBonusToggle
              articleId={article.id}
              label="Research Bonus"
              description={`Extensive research or interviews (+${formatCents(rateConfig.researchBonus)})`}
              field="hasResearchBonus"
              isActive={article.hasResearchBonus || false}
              onToggle={handleRecalculate}
            />
            <InlineBonusToggle
              articleId={article.id}
              label="Time-Sensitive"
              description={`Short notice or breaking news (+${formatCents(rateConfig.timeSensitiveBonus)})`}
              field="hasTimeSensitiveBonus"
              isActive={article.hasTimeSensitiveBonus || false}
              onToggle={handleRecalculate}
            />
            <InlineBonusToggle
              articleId={article.id}
              label="Professional Photos"
              description={`High-quality professional photos (+${formatCents(rateConfig.professionalPhotoBonus)})`}
              field="hasProfessionalPhotos"
              isActive={article.hasProfessionalPhotos || false}
              onToggle={handleRecalculate}
            />
            <InlineBonusToggle
              articleId={article.id}
              label="Professional Graphics"
              description={`Professional graphics/infographics (+${formatCents(rateConfig.professionalGraphicBonus)})`}
              field="hasProfessionalGraphics"
              isActive={article.hasProfessionalGraphics || false}
              onToggle={handleRecalculate}
            />
          </div>

          {/* Actions */}
          <div className="flex flex-wrap gap-2">
            {localPaymentAmount && localPaymentAmount > 0 && (
              <Button
                variant="primary"
                size="sm"
                onClick={handleMarkAsPaidAndNext}
                disabled={isMarkingPaid}
              >
                {isMarkingPaid ? (
                  <LoadingSpinner size="sm" />
                ) : (
                  <>
                    <Check className="w-3 h-3 mr-1" />
                    Mark as Paid & Next
                  </>
                )}
              </Button>
            )}
            <button
              type="button"
              className="btn btn-ghost text-xs px-2 py-1"
              onClick={handleRecalculate}
              disabled={isRecalculating}
            >
              {isRecalculating ? (
                <LoadingSpinner size="sm" />
              ) : (
                <>
                  <RefreshCw className="w-3 h-3 mr-1" />
                  Recalculate
                </>
              )}
            </button>
            <button
              type="button"
              className="btn btn-ghost text-xs px-2 py-1"
              onClick={() => setShowManualInput(!showManualInput)}
            >
              <Calculator className="w-3 h-3 mr-1" />
              {showManualInput ? "Cancel" : "Set Manual"}
            </button>
          </div>

          {/* Manual Amount Input */}
          {showManualInput && (
            <div className="flex gap-2">
              <div className="relative flex-1">
                <DollarSign
                  className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4"
                  style={{ color: "var(--fg-faint)" }}
                />
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  placeholder={
                    localPaymentAmount
                      ? (localPaymentAmount / 100).toFixed(2)
                      : "0.00"
                  }
                  className="input pl-9 w-full"
                />
              </div>
              <Button
                variant="primary"
                size="sm"
                onClick={handleSaveManual}
                disabled={isSavingManual || !manualAmount}
              >
                {isSavingManual ? <LoadingSpinner size="sm" /> : "Save"}
              </Button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ============================================================================
   OVERVIEW MODE - List view with stats
   ============================================================================ */

function OverviewMode({
  filteredArticles,
  totalPayment,
  filter,
  onFilterChange,
  onRefresh,
  onStartReview,
  hasError,
}: {
  filteredArticles: UnpaidArticle[];
  totalPayment: number;
  filter: string;
  onFilterChange: (f: string) => void;
  onRefresh: () => void;
  onStartReview: () => void;
  hasError: boolean;
}) {
  // Group by issue for display
  const issueGroups = (() => {
    const grouped = new Map<
      string,
      {
        issueLabel: string;
        volumeLabel: string;
        articles: UnpaidArticle[];
        totalPayment: number;
      }
    >();

    for (const article of filteredArticles) {
      let key: string;
      let issueLabel: string;
      let volumeLabel: string;

      if (article.issue) {
        key = article.issue.id;
        issueLabel = article.issue.title
          ? `Issue ${article.issue.issueNumber} — ${article.issue.title}`
          : `Issue ${article.issue.issueNumber}`;
        volumeLabel = `Volume ${article.issue.volume.volumeNumber}`;
      } else if (article.volume && article.issueNumber) {
        key = `legacy-v${article.volume}-i${article.issueNumber}`;
        issueLabel = `Issue ${article.issueNumber}`;
        volumeLabel = `Volume ${article.volume}`;
      } else {
        key = "unassigned";
        issueLabel = "Unassigned";
        volumeLabel = "No Volume";
      }

      if (!grouped.has(key)) {
        grouped.set(key, {
          issueLabel,
          volumeLabel,
          articles: [],
          totalPayment: 0,
        });
      }

      const group = grouped.get(key)!;
      group.articles.push(article);
      group.totalPayment += article.paymentAmount || 0;
    }

    return Array.from(grouped.values());
  })();

  return (
    <div
      style={{
        background: "var(--bg-surface)",
        border: "0.5px solid var(--border-default)",
        borderRadius: "8px",
        padding: "1.5rem",
      }}
    >
      {/* Stats */}
      <div
        style={{
          display: "flex",
          gap: "1.5rem",
          marginBottom: "1.5rem",
          paddingBottom: "1rem",
          borderBottom: "0.5px solid var(--border-subtle)",
          flexWrap: "wrap",
          alignItems: "flex-end",
        }}
      >
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              color: "var(--fg-muted)",
              marginBottom: "0.25rem",
            }}
          >
            Unpaid Articles
          </div>
          <div
            style={{
              fontSize: "1.25rem",
              fontWeight: 600,
              color: "var(--fg-default)",
            }}
          >
            {filteredArticles.length}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              color: "var(--fg-muted)",
              marginBottom: "0.25rem",
            }}
          >
            Issues
          </div>
          <div
            style={{
              fontSize: "1.25rem",
              fontWeight: 600,
              color: "var(--fg-default)",
            }}
          >
            {issueGroups.length}
          </div>
        </div>
        <div>
          <div
            style={{
              fontSize: "0.75rem",
              color: "var(--fg-muted)",
              marginBottom: "0.25rem",
            }}
          >
            Total Owed
          </div>
          <div
            style={{
              fontSize: "1.25rem",
              fontWeight: 600,
              color: totalPayment > 0 ? "var(--accent)" : "var(--fg-muted)",
            }}
          >
            {totalPayment > 0 ? formatCents(totalPayment) : "—"}
          </div>
        </div>
        <div
          style={{
            marginLeft: "auto",
            display: "flex",
            alignItems: "center",
            gap: "0.5rem",
          }}
        >
          <button
            onClick={onRefresh}
            className="btn btn-secondary"
            style={{
              padding: "0.5rem 0.75rem",
              fontSize: "0.8125rem",
              gap: "0.375rem",
            }}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            onClick={onStartReview}
            disabled={filteredArticles.length === 0 || hasError}
            className="btn btn-primary"
            style={{
              padding: "0.5rem 1rem",
              fontSize: "0.8125rem",
              gap: "0.375rem",
            }}
          >
            <Play className="w-3.5 h-3.5" />
            Start Review
          </button>
        </div>
      </div>

      {/* Filter */}
      <div style={{ marginBottom: "1rem" }}>
        <div style={{ position: "relative", maxWidth: "400px" }}>
          <Search
            className="w-4 h-4"
            style={{
              position: "absolute",
              left: "0.75rem",
              top: "50%",
              transform: "translateY(-50%)",
              color: "var(--fg-muted)",
            }}
          />
          <input
            type="text"
            placeholder="Filter by article, author, issue, or volume..."
            value={filter}
            onChange={(e) => onFilterChange(e.target.value)}
            className="input"
            style={{ width: "100%", paddingLeft: "2.25rem" }}
          />
        </div>
      </div>

      {/* Issue Groups */}
      <div style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
        {issueGroups.map((group, gi) => (
          <div
            key={gi}
            style={{
              border: "0.5px solid var(--border-default)",
              borderRadius: "6px",
              overflow: "hidden",
            }}
          >
            {/* Issue Header */}
            <div
              style={{
                padding: "0.625rem 1rem",
                background: "var(--bg-subtle)",
                borderBottom: "0.5px solid var(--border-subtle)",
                display: "flex",
                alignItems: "center",
                gap: "0.5rem",
              }}
            >
              <BookOpen
                className="w-4 h-4"
                style={{ color: "var(--fg-muted)", flexShrink: 0 }}
              />
              <span
                style={{
                  fontSize: "0.8125rem",
                  fontWeight: 600,
                  color: "var(--fg-default)",
                }}
              >
                {group.volumeLabel}
              </span>
              <span style={{ fontSize: "0.8125rem", color: "var(--fg-muted)" }}>
                /
              </span>
              <span
                style={{
                  fontSize: "0.8125rem",
                  fontWeight: 500,
                  color: "var(--fg-default)",
                  flex: 1,
                }}
              >
                {group.issueLabel}
              </span>
              <span style={{ fontSize: "0.75rem", color: "var(--fg-muted)" }}>
                {group.articles.length} article
                {group.articles.length !== 1 ? "s" : ""}
              </span>
              {group.totalPayment > 0 && (
                <span
                  style={{
                    fontSize: "0.8125rem",
                    fontWeight: 600,
                    color: "var(--accent)",
                    padding: "0.125rem 0.5rem",
                    background: "var(--bg-surface)",
                    borderRadius: "4px",
                  }}
                >
                  {formatCents(group.totalPayment)}
                </span>
              )}
            </div>

            {/* Article Rows */}
            {group.articles.map((article, idx) => (
              <div
                key={article.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.75rem",
                  padding: "0.625rem 1rem",
                  borderBottom:
                    idx < group.articles.length - 1
                      ? "0.5px solid var(--border-subtle)"
                      : "none",
                }}
              >
                {/* Article info */}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div
                    style={{
                      fontSize: "0.8125rem",
                      fontWeight: 500,
                      color: "var(--fg-default)",
                      whiteSpace: "nowrap",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                    }}
                    title={article.title}
                  >
                    {article.title}
                  </div>
                  <div
                    style={{
                      fontSize: "0.75rem",
                      color: "var(--fg-muted)",
                      display: "flex",
                      alignItems: "center",
                      gap: "0.5rem",
                      marginTop: "0.125rem",
                    }}
                  >
                    <User className="w-3 h-3" />
                    <span>
                      {article.author.givenName} {article.author.surname}
                    </span>
                    <span style={{ color: "var(--fg-faint)" }}>|</span>
                    <span>{article.author.email}</span>
                    <span style={{ color: "var(--fg-faint)" }}>|</span>
                    <span>{article.internalStatus}</span>
                    {article.author.etransferEmail &&
                      article.author.autoDepositAvailable && (
                        <>
                          <span style={{ color: "var(--fg-faint)" }}>|</span>
                          <Banknote
                            className="w-3 h-3"
                            style={{ color: "var(--status-success)" }}
                          />
                          <span style={{ color: "var(--status-success)" }}>
                            {article.author.etransferEmail}
                          </span>
                        </>
                      )}
                  </div>
                </div>

                {/* Eligibility Warning */}
                {!["Faculty", "Staff"].includes(
                  article.author.authorType || "",
                ) ? null : (
                  <span
                    style={{
                      fontSize: "0.6875rem",
                      padding: "0.125rem 0.5rem",
                      borderRadius: "4px",
                      background: "var(--status-warning-bg)",
                      color: "var(--status-warning)",
                      whiteSpace: "nowrap",
                      flexShrink: 0,
                    }}
                  >
                    Not Eligible
                  </span>
                )}

                {/* Tier */}
                <span
                  style={{
                    fontSize: "0.6875rem",
                    padding: "0.125rem 0.5rem",
                    borderRadius: "4px",
                    background: "var(--bg-subtle)",
                    color: "var(--fg-muted)",
                    whiteSpace: "nowrap",
                    flexShrink: 0,
                  }}
                >
                  {article.articleTier}
                </span>

                {/* Amount */}
                <div
                  style={{
                    fontSize: "0.875rem",
                    fontWeight: 600,
                    color: article.paymentAmount
                      ? "var(--accent)"
                      : "var(--fg-faint)",
                    minWidth: "60px",
                    textAlign: "right",
                    flexShrink: 0,
                  }}
                >
                  {article.paymentAmount
                    ? formatCents(article.paymentAmount)
                    : "—"}
                </div>

                {/* View link */}
                <Link
                  to="/article/$articleId"
                  params={{ articleId: article.id }}
                  style={{
                    color: "var(--accent)",
                    textDecoration: "none",
                    flexShrink: 0,
                  }}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                </Link>
              </div>
            ))}
          </div>
        ))}
      </div>

      {filteredArticles.length === 0 && !hasError && (
        <div
          style={{
            textAlign: "center",
            padding: "2rem",
            color: "var(--fg-muted)",
          }}
        >
          {filter
            ? "No articles match your search."
            : "No eligible unpaid articles in this selection."}
        </div>
      )}
    </div>
  );
}

/* ============================================================================
   INLINE BONUS TOGGLE
   ============================================================================ */

function InlineBonusToggle({
  articleId,
  label,
  description,
  field,
  isActive,
  onToggle,
}: {
  articleId: string;
  label: string;
  description: string;
  field: string;
  isActive: boolean;
  onToggle: () => void;
}) {
  const [isToggling, setIsToggling] = useState(false);
  const [toggleError, setToggleError] = useState<string | null>(null);
  const [localActive, setLocalActive] = useState(isActive);

  // Reset when article changes
  useEffect(() => {
    setLocalActive(isActive);
    setToggleError(null);
  }, [articleId, isActive]);

  const handleToggle = async () => {
    if (isToggling) return;
    const newValue = !localActive;
    setLocalActive(newValue);
    setIsToggling(true);
    setToggleError(null);
    try {
      const result = await updateArticleBonusFlags({
        data: { articleId, [field]: newValue },
      });
      if (!result.success) throw new Error(result.error);
      onToggle();
    } catch (error) {
      setToggleError(
        error instanceof Error ? error.message : "Failed to update bonus",
      );
      setLocalActive(!newValue);
    } finally {
      setIsToggling(false);
    }
  };

  return (
    <div
      className="flex items-center justify-between p-2 rounded"
      style={{ background: "var(--bg-subtle)" }}
    >
      <div>
        <p className="text-sm" style={{ color: "var(--fg-default)" }}>
          {label}
        </p>
        <p className="text-xs" style={{ color: "var(--fg-muted)" }}>
          {description}
        </p>
        {toggleError && (
          <p role="alert" style={{ color: "var(--status-error)" }}>
            {toggleError}
          </p>
        )}
      </div>
      <button
        type="button"
        onClick={handleToggle}
        disabled={isToggling}
        className="text-xs px-2 py-1 rounded transition-colors"
        style={{
          background: localActive
            ? "var(--status-success-bg)"
            : "var(--bg-muted)",
          color: localActive ? "var(--status-success)" : "var(--fg-muted)",
          cursor: "pointer",
        }}
      >
        {isToggling ? "..." : localActive ? "Yes" : "No"}
      </button>
    </div>
  );
}
