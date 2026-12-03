import { cleanConvertedMarkdown, stripLeadingTitle } from "../shared/docx-markdown";
import type { Articles, Attachments } from "../shared/model";
import { getStorage } from "../storage";

type ArticleWithDocuments = Pick<Articles, "title" | "content" | "articleFilePath"> & {
  attachments: Attachments[];
};
type FileReader = Pick<ReturnType<typeof getStorage>, "getFile">;

type WordElement = { type: string; children?: WordElement[] };

function withoutInlineImages(element: WordElement): WordElement[] {
  if (element.type === "image") return [];
  if (!element.children) return [element];

  const children = element.children.flatMap(withoutInlineImages);
  if (!children.length && (element.type === "run" || element.type === "hyperlink"))
    return [];
  return [{ ...element, children }];
}

export async function convertWordDocument(buffer: Buffer, format: "markdown" | "html" = "markdown") {
  // Use the browser bundle for Nitro's mammoth dependency.
  const mammoth = await import("mammoth/mammoth.browser");
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength);
  const options = {
    transformDocument: (document: WordElement) => withoutInlineImages(document)[0],
  };
  const result = format === "html"
    ? await mammoth.convertToHtml({ arrayBuffer }, options)
    : await mammoth.convertToMarkdown({ arrayBuffer }, options);
  const content = format === "html"
    ? result.value
    : cleanConvertedMarkdown(result.value);
  return { content, messages: result.messages };
}

export function articleWordDocument(article: ArticleWithDocuments) {
  const candidates = article.attachments.filter((attachment) =>
    attachment.attachmentType === "word_document" && /\.docx$/i.test(attachment.originalFileName));
  const source = article.articleFilePath;
  const originalName = source?.split(/[\\/]/).at(-1);
  return candidates.find((attachment) => attachment.filePath === source)
    ?? candidates.find((attachment) => attachment.originalFileName === originalName)
    ?? candidates.filter((attachment) =>
      !/(?:^|[\s_-])feedback(?:[\s_-]letter)?\.docx$/i.test(attachment.originalFileName))
      .sort((a, b) => +b.createdAt - +a.createdAt || b.id.localeCompare(a.id))[0];
}

export async function resolveArticleDocumentContent(article: ArticleWithDocuments, reader?: FileReader) {
  const stored = article.content ?? "";
  if (stored.trim()) return { content: stored, document: null, documentError: null };
  const document = articleWordDocument(article);
  if (!document) return { content: stored, document: null, documentError: null };

  try {
    const buffer = await (reader ?? getStorage()).getFile(document.filePath);
    if (!buffer?.length) return { content: stored, document, documentError: "The Word attachment is unavailable." };
    const converted = await convertWordDocument(buffer);
    const content = stripLeadingTitle(converted.content, article.title).trim();
    if (!content) return { content: stored, document, documentError: "The Word attachment has no usable article text." };
    return { content, document, documentError: null };
  } catch {
    return { content: stored, document, documentError: "The Word attachment could not be converted." };
  }
}
