import { createFileRoute, Link, useNavigate, useRouter } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { hasPassedApproval } from "../../shared/model";
import {
  ArrowLeft,
  FileText,
  Mail,
  DollarSign,
  EyeOff,
  ChevronDown,
  Trash2,
  Pencil,
  Check,
  X,
} from "lucide-react";
import {
  TierBadge,
  formatDate,
  Section,
  Avatar,
  LoadingSpinner,
  Button,
} from "~/components/Layout";
import {
  updateArticleStatus,
  updateArticle,
  deleteArticle,
  updateArticleFeedbackLetter,
} from "~/lib/mutations";
import {
  PaymentSection,
  VolumeIssueEditor,
  NotesSection,
  PhotoGallery,
  ContentEditor,
  FeedbackEditor,
  DocumentList,
  StatusHistory,
  WordPressPanel,
  UnsavedChangesProvider,
  UnsavedChangesIndicator,
  useTrackUnsaved,
} from "~/components/article";
import { stripLeadingTitle } from "../../shared/docx-markdown";
import type { ContentEditorHandle } from "~/components/article/ContentEditor";
import { articleDisplayAuthor, articleDisplaySubmitted, readSourceProvenance } from "~/lib/source-archive-display";
import { SourceProvenancePanel } from "~/components/article/SourceProvenancePanel";
import { ArticleLabelsEditor } from "~/components/article/ArticleLabelsEditor";

// Server function to fetch article data
const fetchArticleData = createServerFn({ method: "GET" })
  .inputValidator((articleId: string) => {
    if (!articleId || typeof articleId !== "string") {
      throw new Error("Article ID is required");
    }
    return articleId;
  })
  .handler(async ({ data }) => {
    const [{ query }, { resolveArticleDocumentContent }, { captionSetup }, { articleLabelOptions }] = await Promise.all([
      import("../../server/convex"),
      import("../../server/document-content"),
      import("../../server/article-caption"),
      import("../../server/article-labels"),
    ]);
    const [articleData, volumes, labelOptions] = await Promise.all([
      query("getArticleById", { id: data }),
      query("getVolumes"),
      articleLabelOptions(),
    ]);
    const resolved = articleData.article && await resolveArticleDocumentContent(articleData.article);
    const documentDraft = resolved?.document
      ? { name: resolved.document.originalFileName, content: resolved.content, error: resolved.documentError }
      : null;
    return { ...articleData, ...volumes, documentDraft, labelOptions, captionSetup: captionSetup() };
  });

export const Route = createFileRoute("/article/$articleId")({
  component: ArticleDetailPage,
  remountDeps: ({ params }) => params.articleId,
  loader: ({ params }) => fetchArticleData({ data: params.articleId }),
});

const STATUS_OPTIONS = [
  "Draft",
  "Pending Review",
  "In Review",
  "Needs Revision",
  "Approved",
  "In Editing",
  "Ready for Publication",
  "Published",
  "Archived",
];

function ArticleDetailPage() {
  const { article: initialArticle, volumes, documentDraft, captionSetup, labelOptions } = Route.useLoaderData();
  const navigate = useNavigate();
  const router = useRouter();

  // Local article state that can be updated without page reload
  const [articleTitle, setArticleTitle] = useState(initialArticle?.title || "");
  const [articleStatus, setArticleStatus] = useState(
    initialArticle?.internalStatus || "",
  );
  const [articleIssue, setArticleIssue] = useState(
    initialArticle?.publicationIssue || null,
  );
  const [articleIssueId, setArticleIssueId] = useState(
    initialArticle?.issueId || null,
  );

  const [isUpdatingStatus, setIsUpdatingStatus] = useState(false);
  const content = documentDraft?.content ?? initialArticle?.content ?? "";
  const contentEditor = useRef<ContentEditorHandle>(null);
  const [feedbackContent, setFeedbackContent] = useState(
    initialArticle?.feedbackLetter || "",
  );
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Title editing state
  const [isEditingTitle, setIsEditingTitle] = useState(false);
  const [editedTitle, setEditedTitle] = useState(initialArticle?.title || "");
  const [savedTitle, setSavedTitle] = useState(initialArticle?.title || "");
  const [isSavingTitle, setIsSavingTitle] = useState(false);

  // Use initialArticle for static data, local state for editable data
  const article = initialArticle;

  if (!article) {
    return (
      <div className="empty-state" style={{ minHeight: "400px" }}>
        <FileText className="empty-state-icon" />
        <h2 className="empty-state-title">Article not found</h2>
        <p className="empty-state-description">
          This article may have been deleted or moved.
        </p>
        <Link to="/articles" className="btn btn-secondary mt-4">
          <ArrowLeft className="w-4 h-4" />
          Back to articles
        </Link>
      </div>
    );
  }

  const handleStatusChange = async (newStatus: string) => {
    setIsUpdatingStatus(true);
    try {
      const result = await updateArticleStatus({
        data: {
          articleId: article.id,
          status: newStatus,
        },
      });
      if (result.success) {
        setArticleStatus(newStatus);
        await router.invalidate();
      } else {
        console.error("Failed to update status:", result.error);
      }
    } catch (error) {
      console.error("Failed to update status:", error);
    } finally {
      setIsUpdatingStatus(false);
    }
  };

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await deleteArticle({ data: article.id });
      if (result.success) {
        navigate({ to: "/articles" });
      } else {
        alert("Failed to delete article: " + (result.error || "Unknown error"));
      }
    } catch (error) {
      console.error("Failed to delete article:", error);
      alert("Failed to delete article");
    } finally {
      setIsDeleting(false);
      setShowDeleteConfirm(false);
    }
  };

  const handleConvertToMarkdown = async (converted: string) => {
    // The article already has its title, so drop it from the top of the body
    const convertedContent = stripLeadingTitle(converted, articleTitle);
    // Replacing is destructive and auto-saves — confirm when content exists
    if (
      (contentEditor.current?.getDraft() ?? content).trim() &&
      !confirm(
        "This will replace the existing article content with the converted document and save immediately. Continue?",
      )
    ) {
      return;
    }
    await contentEditor.current?.replaceAndSave(convertedContent);
  };

  const handleConvertToFeedback = async (convertedContent: string) => {
    // Replacing is destructive and auto-saves — confirm when content exists
    if (
      feedbackContent.trim() &&
      !confirm(
        "This will replace the existing feedback letter with the converted document and save immediately. Continue?",
      )
    ) {
      return;
    }
    setFeedbackContent(convertedContent);
    // Auto-save the feedback letter
    try {
      await updateArticleFeedbackLetter({
        data: {
          articleId: article.id,
          feedbackLetter: convertedContent,
        },
      });
    } catch (error) {
      console.error("Failed to auto-save feedback letter:", error);
    }
  };

  const handleSaveTitle = async () => {
    if (!editedTitle.trim() || editedTitle === savedTitle) {
      setIsEditingTitle(false);
      setEditedTitle(savedTitle);
      return;
    }

    setIsSavingTitle(true);
    try {
      const result = await updateArticle({
        data: {
          articleId: article.id,
          title: editedTitle.trim(),
        },
      });
      if (result.success) {
        setSavedTitle(editedTitle.trim());
        setArticleTitle(editedTitle.trim());
      } else {
        alert("Failed to update title");
        setEditedTitle(savedTitle);
      }
    } catch (error) {
      console.error("Failed to update title:", error);
      alert("Failed to update title");
      setEditedTitle(savedTitle);
    } finally {
      setIsSavingTitle(false);
      setIsEditingTitle(false);
    }
  };

  const handleCancelTitleEdit = () => {
    setIsEditingTitle(false);
    setEditedTitle(savedTitle);
  };

  const handleTitleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.preventDefault();
      handleSaveTitle();
    } else if (e.key === "Escape") {
      handleCancelTitleEdit();
    }
  };

  const handleIssueSave = (newIssue: typeof articleIssue) => {
    setArticleIssue(newIssue);
    setArticleIssueId(newIssue?.id || null);
  };

  // Track unsaved title changes
  const hasTitleChanges = editedTitle !== savedTitle && isEditingTitle;

  const authorName = articleDisplayAuthor(article);

  const documents = article.attachments.filter(
    (a: any) => a.attachmentType === "word_document",
  );
  const photos = article.attachments.filter(
    (a: any) => a.attachmentType === "photo",
  );

  return (
    <UnsavedChangesProvider>
      <ArticlePageContent
        article={article}
        labelOptions={labelOptions}
        volumes={volumes}
        articleTitle={articleTitle}
        articleStatus={articleStatus}
        articleIssue={articleIssue}
        articleIssueId={articleIssueId}
        isEditingTitle={isEditingTitle}
        setIsEditingTitle={setIsEditingTitle}
        editedTitle={editedTitle}
        setEditedTitle={setEditedTitle}
        isSavingTitle={isSavingTitle}
        handleSaveTitle={handleSaveTitle}
        handleCancelTitleEdit={handleCancelTitleEdit}
        handleTitleKeyDown={handleTitleKeyDown}
        isUpdatingStatus={isUpdatingStatus}
        handleStatusChange={handleStatusChange}
        handleIssueSave={handleIssueSave}
        showDeleteConfirm={showDeleteConfirm}
        setShowDeleteConfirm={setShowDeleteConfirm}
        isDeleting={isDeleting}
        handleDelete={handleDelete}
        content={content}
        contentEditor={contentEditor}
        documentDraft={documentDraft}
        captionSetup={captionSetup}
        feedbackContent={feedbackContent}
        handleConvertToMarkdown={handleConvertToMarkdown}
        handleConvertToFeedback={handleConvertToFeedback}
        authorName={authorName}
        documents={documents}
        photos={photos}
      />
    </UnsavedChangesProvider>
  );
}

// Separate component to use the unsaved changes hook inside the provider
function ArticlePageContent({
  article,
  labelOptions,
  volumes,
  articleTitle,
  articleStatus,
  articleIssue,
  articleIssueId,
  isEditingTitle,
  setIsEditingTitle,
  editedTitle,
  setEditedTitle,
  isSavingTitle,
  handleSaveTitle,
  handleCancelTitleEdit,
  handleTitleKeyDown,
  isUpdatingStatus,
  handleStatusChange,
  handleIssueSave,
  showDeleteConfirm,
  setShowDeleteConfirm,
  isDeleting,
  handleDelete,
  content,
  contentEditor,
  documentDraft,
  captionSetup,
  feedbackContent,
  handleConvertToMarkdown,
  handleConvertToFeedback,
  authorName,
  documents,
  photos,
}: any) {
  const navigate = useNavigate();
  const source = readSourceProvenance(article.sourceProvenance);
  return (
    <>
      <div className="space-y-6">
        {/* Back Link + Unsaved Indicator */}
        <div className="flex items-center justify-between">
          <button
            onClick={() => {
              if (window.history.length > 1) {
                window.history.back();
              } else {
                navigate({ to: "/articles" });
              }
            }}
            className="inline-flex items-center gap-1.5 text-sm"
            style={{
              color: "var(--fg-muted)",
              background: "none",
              border: "none",
              cursor: "pointer",
              padding: 0,
            }}
          >
            <ArrowLeft className="w-4 h-4" />
            Articles
          </button>
          <UnsavedChangesIndicator />
        </div>

        {/* Header */}
        <div
          className="p-4 rounded-lg"
          style={{
            background: "var(--bg-surface)",
            border: "0.5px solid var(--border-default)",
          }}
        >
          <div className="flex items-start justify-between gap-4 mb-4">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-3 mb-2">
                {isEditingTitle ? (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="text"
                      value={editedTitle}
                      onChange={(e) => setEditedTitle(e.target.value)}
                      onKeyDown={handleTitleKeyDown}
                      autoFocus
                      disabled={isSavingTitle}
                      className="input"
                      style={{
                        fontSize: "1.125rem",
                        fontWeight: 600,
                        letterSpacing: "-0.02em",
                        padding: "0.25rem 0.5rem",
                        flex: 1,
                        maxWidth: "500px",
                      }}
                    />
                    <button
                      onClick={handleSaveTitle}
                      disabled={isSavingTitle}
                      className="btn btn-ghost"
                      style={{ padding: "4px" }}
                      title="Save"
                    >
                      {isSavingTitle ? (
                        <LoadingSpinner size="sm" />
                      ) : (
                        <Check
                          className="w-4 h-4"
                          style={{ color: "var(--status-success)" }}
                        />
                      )}
                    </button>
                    <button
                      onClick={handleCancelTitleEdit}
                      disabled={isSavingTitle}
                      className="btn btn-ghost"
                      style={{ padding: "4px" }}
                      title="Cancel"
                    >
                      <X
                        className="w-4 h-4"
                        style={{ color: "var(--fg-muted)" }}
                      />
                    </button>
                  </div>
                ) : (
                  <div className="flex items-center gap-2 group">
                    <h1
                      className="text-lg font-semibold"
                      style={{
                        color: "var(--fg-default)",
                        letterSpacing: "-0.02em",
                      }}
                    >
                      {articleTitle}
                    </h1>
                    <button
                      onClick={() => setIsEditingTitle(true)}
                      className="btn btn-ghost opacity-0 group-hover:opacity-100 transition-opacity flex-shrink-0"
                      style={{ padding: "4px" }}
                      title="Edit title"
                    >
                      <Pencil
                        className="w-3.5 h-3.5"
                        style={{ color: "var(--fg-muted)" }}
                      />
                    </button>
                  </div>
                )}
                {article.prefersAnonymity && !isEditingTitle && (
                  <span
                    className="badge badge-default flex items-center gap-1"
                    title="Author prefers anonymity"
                  >
                    <EyeOff className="w-3 h-3" />
                    Anonymous
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <TierBadge tier={article.articleTier} />
                {hasPassedApproval(articleStatus) && (
                  <span className="badge badge-success" title="Approval is complete in Approved, In Editing, Ready for Publication, and Published. Payment is tracked separately.">
                    <Check className="w-3 h-3 inline mr-1" />
                    Approval complete
                  </span>
                )}
                <span className="text-xs" style={{ color: "var(--fg-muted)" }}>
                  {source && !articleDisplaySubmitted(article) ? "Submission date not recorded" : `Submitted ${formatDate(articleDisplaySubmitted(article))}`}
                </span>
              </div>
            </div>

            {/* Status Selector & Actions */}
            <div className="flex items-center gap-2">
              <div className="relative">
                <select
                  value={articleStatus}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  disabled={isUpdatingStatus}
                  className="select-trigger pr-8"
                  style={{ minWidth: "140px" }}
                >
                  {STATUS_OPTIONS.map((status) => (
                    <option key={status} value={status}>
                      {status}
                    </option>
                  ))}
                </select>
                <ChevronDown
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-4 h-4 pointer-events-none"
                  style={{ color: "var(--fg-faint)" }}
                />
                {isUpdatingStatus && (
                  <div className="absolute inset-0 flex items-center justify-center bg-white/80 rounded-md">
                    <LoadingSpinner size="sm" />
                  </div>
                )}
              </div>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDeleteConfirm(true)}
                title="Delete article"
                style={{ color: "var(--status-error)" }}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </div>
          </div>

          {/* Publication - inline in header */}
          <div
            className="pt-3"
            style={{ borderTop: "0.5px solid var(--border-subtle)" }}
          >
            <VolumeIssueEditor
              articleId={article.id}
              volumes={volumes}
              currentIssueId={articleIssueId}
              currentIssue={articleIssue}
              variant="inline"
              onSave={handleIssueSave}
            />
          </div>
        </div>

        {/* Main Content Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Left Column - Main Content */}
          <div className="lg:col-span-2 space-y-6">
            {/* Documents */}
            <DocumentList
              documents={documents}
              articleId={article.id}
              onConvertToMarkdown={handleConvertToMarkdown}
              onConvertToFeedback={handleConvertToFeedback}
            />

            {/* Photos */}
            <PhotoGallery photos={photos} articleId={article.id} captionSetup={captionSetup}
              getArticleText={() => contentEditor.current?.getDraft() ?? content} />

            {/* Article Content */}
            {source && !content?.trim() && <p className="text-sm rounded-lg p-4" style={{ background: "var(--bg-subtle)", color: "var(--fg-muted)" }}>Original article metadata is available. Full article text has not been recovered from the source archive.</p>}
            <ContentEditor ref={contentEditor} articleId={article.id} initialContent={content}
              initialSavedContent={article.content ?? ""} documentSource={documentDraft} />

            {/* Feedback Letter */}
            <FeedbackEditor
              articleId={article.id}
              initialContent={feedbackContent}
            />

            {/* Notes */}
            <NotesSection articleId={article.id} notes={article.notes} />

            {/* Status History */}
            <StatusHistory history={article.statusHistory} />
          </div>

          {/* Right Column - Sidebar */}
          <div className="space-y-6">
            <SourceProvenancePanel value={article.sourceProvenance} />
            {/* Author Info */}
            <Section title="Author">
              {article.author && (!source || source.originalAuthorName) ? (
                <div className="space-y-3">
                  <Link
                    to="/author/$authorId"
                    params={{ authorId: article.author.id }}
                    className="flex items-center gap-3"
                    style={{ textDecoration: "none" }}
                  >
                    <Avatar name={authorName} />
                    <div>
                      <p
                        className="text-sm font-medium"
                        style={{ color: "var(--fg-default)" }}
                      >
                        {authorName}
                      </p>
                      <p
                        className="text-xs"
                        style={{ color: "var(--fg-muted)" }}
                      >
                        {article.author.role}
                      </p>
                    </div>
                  </Link>

                  <div className="space-y-2">
                    {article.author.email && <div className="flex items-center gap-2">
                      <Mail
                        className="w-4 h-4"
                        style={{ color: "var(--fg-faint)" }}
                      />
                      <a
                        href={`mailto:${article.author.email}`}
                        className="text-sm"
                        style={{ color: "var(--accent)" }}
                      >
                        {article.author.email}
                      </a>
                    </div>}

                    {article.author.autoDepositAvailable && (
                      <div className="flex items-center gap-2">
                        <DollarSign
                          className="w-4 h-4"
                          style={{ color: "var(--status-success)" }}
                        />
                        <span
                          className="text-sm"
                          style={{ color: "var(--fg-muted)" }}
                        >
                          Auto-deposit enabled
                        </span>
                      </div>
                    )}
                  </div>

                  <Link
                    to="/author/$authorId"
                    params={{ authorId: article.author.id }}
                    className="text-xs"
                    style={{ color: "var(--accent)" }}
                  >
                    View author profile →
                  </Link>
                </div>
              ) : (
                <p className="text-sm" style={{ color: "var(--fg-muted)" }}>
                  {source ? "Author not recorded in the source archive" : "Author information not available"}
                </p>
              )}
            </Section>

            {/* Details */}
            <Section title="Details">
              <div className="space-y-3">
                <DetailRow
                  label="Submitted"
                  value={source && !articleDisplaySubmitted(article) ? "Not recorded in source" : formatDate(articleDisplaySubmitted(article))}
                />
                <DetailRow
                  label="Last Updated"
                  value={formatDate(article.updatedAt)}
                />
                {article.multimediaTypes.length > 0 && (
                  <DetailRow
                    label="Multimedia"
                    value={
                      <div className="flex flex-wrap gap-1">
                        {article.multimediaTypes.map((m: any) => (
                          <span key={m.id} className="badge badge-default">
                            {m.multimediaType}
                          </span>
                        ))}
                      </div>
                    }
                  />
                )}
                <ArticleLabelsEditor articleId={article.id} initialLabels={article.labels} labelOptions={labelOptions} />
              </div>
            </Section>

            <WordPressPanel
              articleId={article.id}
              status={articleStatus}
              publications={article.publications || []}
            />

            {/* Payment */}
            <Section title="Payment">
              {source && article.paymentStatus == null && article.paymentAmount == null ? <div className="space-y-3">
                <p className="text-sm" style={{ color: "var(--fg-muted)" }}>Payment information was not verified in the original source archive.</p>
                <details><summary className="text-xs cursor-pointer" style={{ color: "var(--accent)" }}>Record verified payment details</summary><div className="mt-3"><PaymentSection article={article} /></div></details>
              </div> : <PaymentSection article={article} />}
            </Section>
          </div>
        </div>
      </div>

      {/* Delete Confirmation Modal */}
      {showDeleteConfirm && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 100,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "1rem",
          }}
        >
          <div
            style={{
              position: "absolute",
              inset: 0,
              background: "rgba(0, 0, 0, 0.5)",
              backdropFilter: "blur(4px)",
            }}
            onClick={() => setShowDeleteConfirm(false)}
          />
          <div
            style={{
              position: "relative",
              background: "var(--bg-surface)",
              borderRadius: "12px",
              boxShadow: "0 25px 50px -12px rgba(0, 0, 0, 0.25)",
              width: "100%",
              maxWidth: "400px",
              padding: "1.5rem",
            }}
          >
            <div className="flex items-start gap-3 mb-4">
              <div
                className="p-2 rounded-lg"
                style={{ background: "var(--status-error-bg)" }}
              >
                <Trash2
                  className="w-5 h-5"
                  style={{ color: "var(--status-error)" }}
                />
              </div>
              <div>
                <h3
                  className="text-base font-semibold"
                  style={{ color: "var(--fg-default)" }}
                >
                  Delete Article
                </h3>
                <p
                  className="text-sm mt-1"
                  style={{ color: "var(--fg-muted)" }}
                >
                  Are you sure you want to delete "{articleTitle}"? This will
                  also delete all attached documents and photos. This action
                  cannot be undone.
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowDeleteConfirm(false)}
                disabled={isDeleting}
              >
                Cancel
              </Button>
              <button
                onClick={handleDelete}
                disabled={isDeleting}
                className="px-4 py-2 text-sm font-medium rounded-md"
                style={{
                  background: "var(--status-error)",
                  color: "white",
                  opacity: isDeleting ? 0.7 : 1,
                }}
              >
                {isDeleting ? "Deleting..." : "Delete"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function DetailRow({
  label,
  value,
}: {
  label: string;
  value: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-sm" style={{ color: "var(--fg-muted)" }}>
        {label}
      </span>
      {typeof value === "string" ? (
        <span className="text-sm" style={{ color: "var(--fg-default)" }}>
          {value}
        </span>
      ) : (
        value
      )}
    </div>
  );
}
