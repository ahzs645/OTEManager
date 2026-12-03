import { createFileRoute } from "@tanstack/react-router";
import JSZip from "jszip";

// SharePoint article type from export
interface SharePointArticle {
  Id: number;
  FileLeafRef: string;
  Title: string;
  Internal_x0020_Status?: string;
  Given_x0020_Name?: string;
  Surname?: string;
  Payment_x0020_Status?: boolean;
  Article_x0020_Tier?: string;
  Multimedia_x0020_Types?: string | string[] | null;
  Prefers_x0020_Anonymity?: boolean;
  Contact_x0020_Email?: string;
  Autodeposit?: boolean;
  Total_x0020_Payment?: number | null;
  e_x002d_Transfer_x0020_Email?: string;
  role?: string | { Value?: string };
  Volume?: string | number | null;
  Issue?: string | number | null;
  Article_x0020_Content1?: string | null;
  Bonus_x0020_Type?: string | null;
  Created?: string;
  Modified?: string;
  _fullName?: string;
  _files?: Array<{
    name: string;
    size: number;
    isImage: boolean;
    isDocument: boolean;
    metadata?: {
      Caption?: string;
    };
  }>;
  _images?: Array<{
    name: string;
    metadata?: {
      Caption?: string;
    };
  }>;
  _documents?: Array<{
    name: string;
  }>;
}

// Status mapping from SharePoint to our schema
const STATUS_MAP: Record<string, string> = {
  Draft: "Draft",
  Accepted: "Approved",
  Rejected: "Archived",
  Backlog: "Pending Review",
  "Pending Review": "Pending Review",
  "In Progress": "In Review",
  "In Review": "In Review",
  "Needs Revision": "Needs Revision",
  Approved: "Approved",
  "In Editing": "In Editing",
  "Ready for Publication": "Ready for Publication",
  Published: "Published",
  Archived: "Archived",
};

// Role mapping
const STUDENT_TYPE_MAP: Record<string, string> = {
  Undergrad: "Undergrad",
  Grad: "Grad",
  Graduate: "Grad",
  Alumni: "Alumni",
  Faculty: "Other",
  Staff: "Other",
  Other: "Other",
};

const attachmentKinds = ["documents", "photos", "graphics"] as const;
type AttachmentKind = (typeof attachmentKinds)[number];
const attachmentTypes = {
  documents: "word_document",
  photos: "photo",
  graphics: "graphic",
} as const;
const multimediaTypes = ["Photo", "Graphic", "Video", "Audio"] as const;

function parseIssueNumber(value: SharePointArticle["Volume"], field: string) {
  const input = typeof value === "string" ? value.trim() : value;
  if (input == null || input === "") return null;
  const number =
    typeof input === "string" && /^[+-]?\d+(?:\.0+)?$/.test(input)
      ? Number(input)
      : input;
  if (typeof number !== "number" || !Number.isSafeInteger(number))
    throw new Error(`${field} must be a whole number or blank`);
  return number;
}

function sanitizeFilename(filename: string): string {
  return filename
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .substring(0, 255);
}

function getMimeType(filename: string, pathMod: typeof import("path")): string {
  const ext = pathMod.extname(filename).toLowerCase();
  const mimeTypes: Record<string, string> = {
    ".docx":
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ".doc": "application/msword",
    ".pdf": "application/pdf",
    ".txt": "text/plain",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".png": "image/png",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".heic": "image/heic",
    ".svg": "image/svg+xml",
  };
  return mimeTypes[ext] || "application/octet-stream";
}

function getAttachmentKind(
  filename: string,
  pathMod: typeof import("path"),
): AttachmentKind | null {
  const ext = pathMod.extname(filename).toLowerCase();
  if (ext === ".svg") return "graphics";
  if ([".jpg", ".jpeg", ".png", ".gif", ".webp", ".heic"].includes(ext))
    return "photos";
  if ([".docx", ".doc", ".pdf", ".txt"].includes(ext)) return "documents";
  return null;
}

// Normalize folder name for matching (handle encoding issues with special chars)
function normalizeFolderName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[\u2018\u2019\u201A\u201B\u0060\u00B4]/g, "'") // Normalize various apostrophe types
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"') // Normalize various quote types
    .replace(/[^\x20-\x7E]/g, "") // Remove non-ASCII chars that might be corrupted
    .trim();
}

// Find matching folder in a directory, handling encoding differences
async function findMatchingFolder(
  baseDir: string,
  targetName: string,
  fs: typeof import("fs").promises,
  pathMod: typeof import("path"),
): Promise<string | null> {
  try {
    const folders = (await fs.readdir(baseDir, { withFileTypes: true }))
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name);
    const normalizedTarget = normalizeFolderName(targetName);

    // First try exact match
    if (folders.includes(targetName)) {
      return pathMod.join(baseDir, targetName);
    }

    // Then try normalized match
    for (const folder of folders) {
      if (normalizeFolderName(folder) === normalizedTarget) {
        return pathMod.join(baseDir, folder);
      }
    }

    // Finally try a fuzzy match - strip all non-alphanumeric
    const fuzzyTarget = targetName.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
    for (const folder of folders) {
      const fuzzyFolder = folder.replace(/[^a-zA-Z0-9]/g, "").toLowerCase();
      if (fuzzyFolder === fuzzyTarget) {
        return pathMod.join(baseDir, folder);
      }
    }

    return null;
  } catch {
    return null;
  }
}

async function findArticleFiles(
  exportDir: string,
  bundleFolders: Map<string, string>,
  article: SharePointArticle,
  fs: typeof import("fs").promises,
  pathMod: typeof import("path"),
) {
  const files = {
    documents: new Map<string, string>(),
    photos: new Map<string, string>(),
    graphics: new Map<string, string>(),
  };
  async function addFiles(folder: string, kinds: readonly AttachmentKind[]) {
    const entries = await fs.readdir(folder, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isFile() || entry.name.startsWith(".")) continue;
      const kind = getAttachmentKind(entry.name, pathMod);
      if (kind && kinds.includes(kind))
        files[kind].set(entry.name, pathMod.join(folder, entry.name));
    }
  }

  const bundleFolder = bundleFolders.get(String(article.Id));
  if (bundleFolder) await addFiles(bundleFolder, attachmentKinds);
  for (const kind of attachmentKinds) {
    const folder = await findMatchingFolder(
      pathMod.join(exportDir, kind),
      article.FileLeafRef || article.Title,
      fs,
      pathMod,
    );
    if (folder)
      await addFiles(
        folder,
        kind === "photos" ? ["photos", "graphics"] : [kind],
      );
  }
  return files;
}

export const Route = createFileRoute("/api/sharepoint/import")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        // Declared outside the try so the catch can clean it up on failure
        let tempDir: string | null = null;
        try {
          const records = await import("../../../../server/records");
          const { copyIncomingWordText } = await import(
            "../../../../server/import-article-documents"
          );

          const { promises: fs } = await import("fs");
          const pathMod = await import("path");

          const formData = await request.formData();
          const file = formData.get("file") as File | null;
          const folderPath = formData.get("folderPath") as string | null;
          const mode = (formData.get("mode") as string) || "merge";
          const previewOnly = formData.get("preview") === "true";
          if (mode !== "merge" && mode !== "replace")
            return Response.json(
              { error: "Invalid import mode" },
              { status: 400 },
            );

          const stats = {
            authors: { imported: 0, skipped: 0 },
            articles: { imported: 0, skipped: 0, updated: 0 },
            attachments: { imported: 0, skipped: 0 },
            documentText: { imported: 0, warnings: [] as string[] },
            errors: [] as string[],
          };

          // Get storage provider
          const { getStorage } = await import("../../../../storage");
          const storage = getStorage();

          let articlesData: SharePointArticle[] = [];
          let exportDir: string;

          // Handle ZIP file upload
          if (file && file.size > 0) {
            const arrayBuffer = await file.arrayBuffer();
            const zip = await JSZip.loadAsync(arrayBuffer);

            // Find the JSON file
            const jsonFile = Object.keys(zip.files).find(
              (name) => name.endsWith(".json") && !name.startsWith("__MACOSX"),
            );
            if (!jsonFile) {
              return Response.json(
                { error: "No JSON file found in ZIP" },
                { status: 400 },
              );
            }

            const jsonContent = await zip.files[jsonFile].async("string");
            articlesData = JSON.parse(jsonContent);

            // Detect root folder prefix (e.g., "ote-export-2026-01-30-214907/")
            // by looking at the JSON file path
            const jsonDir = pathMod.dirname(jsonFile);
            const rootPrefix = jsonDir && jsonDir !== "." ? jsonDir + "/" : "";

            const { tmpdir } = await import("node:os");
            tempDir = await fs.mkdtemp(
              pathMod.join(tmpdir(), "sharepoint-import-"),
            );
            exportDir = tempDir;
            for (const [filename, zipEntry] of Object.entries(zip.files)) {
              if (zipEntry.dir || filename.startsWith("__MACOSX/")) continue;
              if (!getAttachmentKind(filename, pathMod)) continue;
              const normalizedFilename = filename.startsWith(rootPrefix)
                ? filename.slice(rootPrefix.length)
                : filename;
              const filePath = pathMod.resolve(exportDir, normalizedFilename);
              if (!filePath.startsWith(exportDir + pathMod.sep)) {
                console.warn(`Skipping unsafe ZIP entry: ${filename}`);
                continue;
              }
              await fs.mkdir(pathMod.dirname(filePath), { recursive: true });
              await fs.writeFile(filePath, await zipEntry.async("nodebuffer"));
            }
          }
          // Handle folder path
          else if (folderPath) {
            // Validate folder exists
            try {
              await fs.access(folderPath);
            } catch {
              return Response.json(
                { error: `Folder not found: ${folderPath}` },
                { status: 400 },
              );
            }

            // Find JSON file in folder
            const files = await fs.readdir(folderPath);
            const jsonFile = files.find((f) => f.endsWith(".json"));
            if (!jsonFile) {
              return Response.json(
                { error: "No JSON file found in folder" },
                { status: 400 },
              );
            }

            const jsonContent = await fs.readFile(
              pathMod.join(folderPath, jsonFile),
              "utf-8",
            );
            articlesData = JSON.parse(jsonContent);

            exportDir = folderPath;
          } else {
            return Response.json(
              { error: "No file or folder path provided" },
              { status: 400 },
            );
          }

          if (!Array.isArray(articlesData)) {
            return Response.json(
              { error: "Invalid JSON format - expected array of articles" },
              { status: 400 },
            );
          }

          // M365 Tools places each article's files in a folder ending with its
          // SharePoint ID. The ID still matches if the export sanitized the title.
          const bundleFolders = new Map<string, string>();
          for (const entry of await fs.readdir(exportDir, {
            withFileTypes: true,
          })) {
            const id =
              entry.isDirectory() && entry.name.match(/ \((\d+)\)$/)?.[1];
            if (id && !bundleFolders.has(id))
              bundleFolders.set(id, pathMod.join(exportDir, entry.name));
          }

          // Preview mode - calculate what will happen without importing
          if (previewOnly) {
            const previewStats = {
              articles: { new: 0, update: 0, skip: 0 },
              authors: { new: 0, existing: 0 },
              files: { documents: 0, photos: 0, graphics: 0 },
              articlePreviews: [] as Array<{
                title: string;
                author: string;
                email: string;
                status: "new" | "update" | "skip";
                documents: number;
                photos: number;
                graphics: number;
              }>,
            };

            const seenEmails = new Set<string>();
            const existingAuthorsCache = new Map<string, boolean>();

            for (const article of articlesData) {
              const email = article.Contact_x0020_Email?.toLowerCase().trim();
              if (!email) {
                previewStats.articles.skip++;
                continue;
              }

              // Check author
              if (!seenEmails.has(email)) {
                seenEmails.add(email);
                if (!existingAuthorsCache.has(email)) {
                  // email is lowercased above; compare case-insensitively so
                  // mixed-case emails already in the DB still match
                  const existingAuthor = await records
                    .list("authors")
                    .then((rows) =>
                      rows.find(
                        (row) =>
                          row.email.toLowerCase() === email.toLowerCase(),
                      ),
                    );
                  existingAuthorsCache.set(email, !!existingAuthor);
                }
                if (existingAuthorsCache.get(email)) {
                  previewStats.authors.existing++;
                } else {
                  previewStats.authors.new++;
                }
              }

              // Check article - first by SharePoint ID, then by title + author
              const sharePointId = `sp-${article.Id}`;
              let existingArticle = await records
                .list("articles")
                .then((rows) =>
                  rows.find((row) =>
                    (row.formResponseId || "")
                      .split(",")
                      .includes(sharePointId),
                  ),
                );

              // If no match by SharePoint ID, check by title + author email
              const articleTitle = (article.Title || article.FileLeafRef || "")
                .toLowerCase()
                .trim();
              if (!existingArticle && articleTitle) {
                // Find article with same title and same author email
                const matchingAuthors = new Set(
                  (await records.list("authors"))
                    .filter((a) => a.email.toLowerCase() === email)
                    .map((a) => a.id),
                );
                const titleMatch = (await records.list("articles"))
                  .filter(
                    (a) =>
                      a.title.toLowerCase().trim() === articleTitle &&
                      matchingAuthors.has(a.authorId),
                  )
                  .slice(0, 1);

                if (titleMatch.length > 0) {
                  existingArticle = { id: titleMatch[0].id } as any;
                }
              }

              let articleStatus: "new" | "update" | "skip" = "new";
              if (existingArticle) {
                if (mode === "merge") {
                  articleStatus = "skip";
                  previewStats.articles.skip++;
                } else {
                  articleStatus = "update";
                  previewStats.articles.update++;
                }
              } else {
                previewStats.articles.new++;
              }

              const files = await findArticleFiles(
                exportDir,
                bundleFolders,
                article,
                fs,
                pathMod,
              );
              previewStats.files.documents += files.documents.size;
              previewStats.files.photos += files.photos.size;
              previewStats.files.graphics += files.graphics.size;

              previewStats.articlePreviews.push({
                title: article.Title || article.FileLeafRef,
                author:
                  `${article.Given_x0020_Name || ""} ${article.Surname || ""}`.trim() ||
                  "Unknown",
                email,
                status: articleStatus,
                documents: files.documents.size,
                photos: files.photos.size,
                graphics: files.graphics.size,
              });
            }

            return Response.json({
              success: true,
              preview: true,
              stats: previewStats,
            });
          }

          // Track authors by email to avoid duplicates
          const authorCache = new Map<string, string>(); // email -> id

          // Link imported volume/issue numbers to existing issue records, so the
          // articles show up in issue counts and exports
          const volumeNumbers = new Map(
            (await records.list("volumes")).map((v) => [v.id, v.volumeNumber]),
          );
          const issueIdsByNumber = new Map(
            (await records.list("issues")).map((i) => [
              `${volumeNumbers.get(i.volumeId)}-${i.issueNumber}`,
              i.id,
            ]),
          );

          for (const article of articlesData) {
            try {
              const email = article.Contact_x0020_Email?.toLowerCase().trim();
              if (!email) {
                stats.errors.push(
                  `Skipping "${article.Title}" - no email address`,
                );
                continue;
              }

              // Check for existing article - first by SharePoint ID, then by title + author
              const sharePointId = `sp-${article.Id}`;
              let existingArticle = await records
                .list("articles")
                .then((rows) =>
                  rows.find((row) =>
                    (row.formResponseId || "")
                      .split(",")
                      .includes(sharePointId),
                  ),
                );

              // If no match by SharePoint ID, check by title + author email
              const articleTitle = (article.Title || article.FileLeafRef || "")
                .toLowerCase()
                .trim();
              if (!existingArticle && articleTitle) {
                const matchingAuthors = new Set(
                  (await records.list("authors"))
                    .filter((a) => a.email.toLowerCase() === email)
                    .map((a) => a.id),
                );
                const titleMatch = (await records.list("articles"))
                  .filter(
                    (a) =>
                      a.title.toLowerCase().trim() === articleTitle &&
                      matchingAuthors.has(a.authorId),
                  )
                  .slice(0, 1);

                if (titleMatch.length > 0) {
                  existingArticle = titleMatch[0] as any;
                }
              }

              const skipArticle = !!existingArticle && mode === "merge";
              if (skipArticle) stats.articles.skipped++;
              const volume = skipArticle
                ? null
                : parseIssueNumber(article.Volume, "Volume");
              const issue = skipArticle
                ? null
                : parseIssueNumber(article.Issue, "Issue");

              // Get or create author
              let authorId = skipArticle
                ? existingArticle!.authorId
                : authorCache.get(email);
              if (!authorId) {
                // email is lowercased above; compare case-insensitively so
                // mixed-case emails already in the DB still match
                const existingAuthor = await records
                  .list("authors")
                  .then((rows) =>
                    rows.find(
                      (row) => row.email.toLowerCase() === email.toLowerCase(),
                    ),
                  );

                if (existingAuthor) {
                  authorId = existingAuthor.id;
                  stats.authors.skipped++;
                } else {
                  const studentType =
                    STUDENT_TYPE_MAP[
                      (typeof article.role === "object"
                        ? article.role?.Value
                        : article.role) || ""
                    ] || null;
                  const [newAuthor] = await records
                    .insert("authors", {
                      givenName: article.Given_x0020_Name || "Unknown",
                      surname: article.Surname || "",
                      email: email,
                      role: "Guest Contributor",
                      authorType: "Student",
                      studentType: studentType as any,
                      autoDepositAvailable: article.Autodeposit || false,
                      etransferEmail:
                        article.e_x002d_Transfer_x0020_Email || null,
                    })
                    .then((row) => [row]);
                  authorId = newAuthor.id;
                  stats.authors.imported++;
                }
                authorCache.set(email, authorId);
              }

              // Create or update article
              const hasExistingPayment =
                article.Total_x0020_Payment != null &&
                article.Total_x0020_Payment > 0;

              const articleValues = {
                title: article.Title || article.FileLeafRef,
                authorId: authorId,
                articleTier:
                  (article.Article_x0020_Tier as any) || "Tier 1 (Basic)",
                internalStatus:
                  (STATUS_MAP[article.Internal_x0020_Status || ""] as any) ||
                  "Pending Review",
                automationStatus: "Completed" as const,
                prefersAnonymity: article.Prefers_x0020_Anonymity || false,
                paymentStatus: article.Payment_x0020_Status || false,
                paymentAmount: article.Total_x0020_Payment
                  ? Math.round(article.Total_x0020_Payment * 100)
                  : null,
                paymentIsManual: hasExistingPayment,
                submittedAt: article.Created ? new Date(article.Created) : null,
                volume,
                issue,
                content: article.Article_x0020_Content1 || null,
                formResponseId: [
                  ...new Set([
                    ...(existingArticle?.formResponseId || "")
                      .split(",")
                      .filter(Boolean),
                    sharePointId,
                  ]),
                ].join(","),
              };

              const linkedIssueId =
                articleValues.volume != null && articleValues.issue != null
                  ? issueIdsByNumber.get(
                      `${articleValues.volume}-${articleValues.issue}`,
                    )
                  : undefined;
              if (linkedIssueId)
                Object.assign(articleValues, { issueId: linkedIssueId });

              let newArticleId: string;

              if (skipArticle) {
                newArticleId = existingArticle!.id;
              } else if (existingArticle && mode === "replace") {
                // Update existing article
                await records.patch("articles", existingArticle.id, {
                  ...articleValues,
                  updatedAt: new Date(),
                });
                newArticleId = existingArticle.id;
                stats.articles.updated++;
              } else {
                // Create new article
                const [newArticle] = await records
                  .insert("articles", articleValues)
                  .then((row) => [row]);
                newArticleId = newArticle.id;
                stats.articles.imported++;
              }

              // A merge retries missing files while retaining existing article metadata.
              // Replacement updates each attachment at its stable destination path.
              const existingAttachments = (
                await records.list("attachments")
              ).filter((a) => a.articleId === newArticleId);
              const files = await findArticleFiles(
                exportDir,
                bundleFolders,
                article,
                fs,
                pathMod,
              );
              let photoNumber = 1;
              for (const kind of attachmentKinds) {
                for (const [fileName, filePath] of files[kind]) {
                  const imageNumber =
                    kind === "documents" ? null : photoNumber++;
                  try {
                    const sanitizedName = sanitizeFilename(fileName);
                    const destPath = `${kind}/${newArticleId}/${sanitizedName}`;
                    const existing = existingAttachments.find(
                      (a) => a.filePath === destPath,
                    );
                    if (
                      existing &&
                      mode === "merge" &&
                      (await storage.exists(destPath))
                    ) {
                      stats.attachments.skipped++;
                      continue;
                    }
                    const fileBuffer = await fs.readFile(filePath);
                    await storage.saveFile(destPath, fileBuffer);
                    const values = {
                      articleId: newArticleId,
                      attachmentType: attachmentTypes[kind],
                      fileName: sanitizedName,
                      originalFileName: fileName,
                      filePath: destPath,
                      fileSize: fileBuffer.length,
                      mimeType: getMimeType(fileName, pathMod),
                      ...(imageNumber !== null
                        ? {
                            caption:
                              (kind === "graphics"
                                ? article._files
                                : article._images
                              )?.find((img) => img.name === fileName)?.metadata
                                ?.Caption || null,
                            photoNumber: imageNumber,
                          }
                        : {}),
                    };
                    if (existing)
                      await records.patch("attachments", existing.id, values);
                    else
                      existingAttachments.push(
                        await records.insert("attachments", values),
                      );
                    stats.attachments.imported++;
                  } catch (error) {
                    stats.errors.push(
                      `Failed to import "${fileName}" for "${article.Title}": ${error instanceof Error ? error.message : String(error)}`,
                    );
                  }
                }
              }

              if (existingAttachments.some((attachment) =>
                attachment.attachmentType === "word_document" &&
                /\.docx$/i.test(attachment.originalFileName))) {
                const result = await copyIncomingWordText(newArticleId);
                if (result.status === "imported") stats.documentText.imported++;
                if (result.status === "failed")
                  stats.documentText.warnings.push(`${article.Title}: ${result.error}`);
              }

              // Add multimedia types if present
              if (article.Multimedia_x0020_Types) {
                const types = Array.isArray(article.Multimedia_x0020_Types)
                  ? article.Multimedia_x0020_Types
                  : article.Multimedia_x0020_Types.split(",");
                const existingTypes = new Set(
                  (await records.list("articleMultimediaTypes"))
                    .filter((row) => row.articleId === newArticleId)
                    .map((row) => row.multimediaType),
                );
                for (const type of types) {
                  const mappedType = multimediaTypes.find(
                    (supportedType) => supportedType === type.trim(),
                  );

                  if (mappedType && !existingTypes.has(mappedType)) {
                    await records.insert("articleMultimediaTypes", {
                      articleId: newArticleId,
                      multimediaType: mappedType,
                    });
                    existingTypes.add(mappedType);
                  }
                }
              }
            } catch (error) {
              stats.errors.push(
                `Error importing "${article.Title}": ${error instanceof Error ? error.message : "Unknown error"}`,
              );
            }
          }

          return Response.json({
            success: true,
            stats,
            message: `Imported ${stats.articles.imported} articles, ${stats.authors.imported} authors, ${stats.attachments.imported} files`,
          });
        } catch (error) {
          console.error("SharePoint import error:", error);
          return Response.json(
            {
              error: error instanceof Error ? error.message : "Import failed",
            },
            { status: 500 },
          );
        } finally {
          if (tempDir) {
            const { promises: fs } = await import("fs");
            await fs
              .rm(tempDir, { recursive: true, force: true })
              .catch(() => {});
          }
        }
      },
    },
  },
});
