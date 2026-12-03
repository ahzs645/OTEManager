import { mutate, query } from "./convex";
import { articleWordDocument, resolveArticleDocumentContent } from "./document-content";

export const draftWordStatuses = ["Draft", "Pending Review"] as const;

export async function copyArticleWordText(
  articleId: string,
  { draftOnly = false, preview = false } = {},
) {
  const { article } = await query("getArticleById", { id: articleId });
  if (!article) return { status: "skipped" as const, articleId, reason: "Article not found." };
  const details = { articleId, title: article.title };
  if (draftOnly && !draftWordStatuses.some((status) => status === article.internalStatus))
    return { ...details, status: "skipped" as const, reason: "Article is past draft intake." };
  if (article.content?.trim())
    return { ...details, status: "skipped" as const, reason: "Article already has text." };

  const { content, document, documentError } = await resolveArticleDocumentContent(article);
  if (!document)
    return { ...details, status: "skipped" as const, reason: "No Word manuscript found." };
  const source = { ...details, attachmentId: document.id, fileName: document.originalFileName };
  if (documentError) return { ...source, status: "failed" as const, error: documentError };
  if (preview) return { ...source, status: "ready" as const, characters: content.length };

  try {
    const result = await mutate("importArticleDocumentContent", {
      articleId, attachmentId: document.id, filePath: document.filePath, content,
    });
    return result.imported
      ? { ...source, status: "imported" as const, characters: content.length }
      : { ...source, status: "skipped" as const, reason: "Article changed before the text could be copied." };
  } catch {
    return { ...source, status: "failed" as const, error: "Could not save the document text." };
  }
}

export async function listWordDrafts(status: (typeof draftWordStatuses)[number], page: number) {
  const result = await query("getArticles", { status, page, limit: 20 });
  const drafts = result.articles.flatMap((article) => {
    if (article.content?.trim()) return [];
    const document = articleWordDocument(article);
    return document ? [{
      articleId: article.id,
      title: article.title,
      submittedAt: article.submittedAt,
      issueId: article.issueId,
      attachmentId: document.id,
      fileName: document.originalFileName,
    }] : [];
  });
  return { drafts, nextPage: page < result.totalPages ? page + 1 : null };
}

export async function copyIncomingWordText(articleId: string) {
  try {
    return await copyArticleWordText(articleId, { draftOnly: true });
  } catch (error) {
    console.warn("Could not check incoming Word manuscript", articleId, error);
    return { status: "failed" as const, error: "Could not check the Word manuscript." };
  }
}

export async function importArticleDocumentPage(cursor: string | null) {
  const page = await query("getArticleDocumentImportPage", { cursor });
  const failures: { articleId: string; title: string; error: string }[] = [];
  let imported = 0;
  for (const articleId of page.articleIds) {
    const result = await copyArticleWordText(articleId);
    if (result.status === "imported") imported += 1;
    if (result.status === "failed")
      failures.push({ articleId, title: result.title, error: result.error });
  }
  return { scanned: page.scanned, nextCursor: page.nextCursor, imported, failures };
}
