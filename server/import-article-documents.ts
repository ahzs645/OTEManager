import { mutate, query } from "./convex";
import { resolveArticleDocumentContent } from "./document-content";

export async function importArticleDocumentPage(cursor: string | null) {
  const page = await query("getArticleDocumentImportPage", { cursor });
  const failures: { articleId: string; title: string; error: string }[] = [];
  let imported = 0;
  for (const articleId of page.articleIds) {
    const { article } = await query("getArticleById", { id: articleId });
    if (!article) continue;
    const { content, document, documentError } = await resolveArticleDocumentContent(article);
    if (!document) continue;
    if (documentError) {
      failures.push({ articleId, title: article.title, error: documentError });
      continue;
    }
    try {
      const result = await mutate("importArticleDocumentContent", {
        articleId, attachmentId: document.id, filePath: document.filePath, content,
      });
      if (result.imported) imported += 1;
    } catch {
      failures.push({ articleId, title: article.title, error: "Could not save the document text." });
    }
  }
  return { scanned: page.scanned, nextCursor: page.nextCursor, imported, failures };
}
