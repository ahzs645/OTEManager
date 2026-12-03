// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import { Document, HeadingLevel, ImageRun, Packer, Paragraph, TextRun } from "docx";
import sharp from "sharp";
import { handleArticleCaption } from "../server/article-caption";
import { resolveArticleDocumentContent } from "../server/document-content";
import type { Attachments } from "../shared/model";
import { publicationShortcuts } from "../shared/publication-shortcuts";

const { get, getFile } = vi.hoisted(() => ({ get: vi.fn(), getFile: vi.fn() }));
vi.mock("../server/records", () => ({ get }));
vi.mock("../storage", () => ({ getStorage: () => ({ getFile }) }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.resetAllMocks();
});

test("publication shortcuts distinguish the series order from the creation date", () => {
  const issue = (id: string, issueNumber: number, created: string) => ({
    id, issueNumber, title: null, releaseDate: null, createdAt: new Date(created),
  });
  const { latest, newest } = publicationShortcuts([
    { id: "v33", volumeNumber: 33, year: 2026, issues: [] },
    { id: "v31", volumeNumber: 31, year: 2024, issues: [issue("late-import", 20, "2026-11-21")] },
    { id: "v32", volumeNumber: 32, year: 2025, issues: [
      issue("next", 3, "2026-10-01"), issue("earlier", 1, "2026-10-10"),
    ] },
  ]);
  expect(latest?.issue.id).toBe("next");
  expect(newest?.issue.id).toBe("late-import");
  expect(publicationShortcuts([]).latest).toBeUndefined();
});

const word = (id: string, name: string, day: number): Attachments => ({
  id, articleId: "article", attachmentType: "word_document",
  filePath: "fixtures/" + name, fileName: name, originalFileName: name,
  fileSize: null, mimeType: null, caption: null, photoNumber: null, includeInExport: null,
  createdAt: new Date(Date.UTC(2025, 10, day)),
});

test("Word submissions keep body text and captions without importing inline images", async () => {
  const original = word("original", "manuscript.docx", 1);
  const revised = word("revision", "revision.docx", 3);
  const feedback = word("feedback", "Author Feedback Letter.docx", 4);
  const article = {
    title: "Fixture article", content: " ", articleFilePath: original.filePath,
    attachments: [feedback, revised, original],
  };
  const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: "#346266" } }).png().toBuffer();
  const buffer = await Packer.toBuffer(new Document({ sections: [{ children: [
    new Paragraph({ text: "Fixture article", heading: HeadingLevel.HEADING_1 }),
    new Paragraph({ children: [new TextRun({ text: "A bold example", bold: true })] }),
    new Paragraph({ children: [new ImageRun({
      type: "png",
      data: image,
      transformation: { width: 12, height: 12 },
      altText: { title: "Fixture photo", description: "Image description", name: "photo" },
    })] }),
    new Paragraph({ children: [new TextRun({ text: "The original caption.", italics: true })] }),
  ] }] }));
  const reader = { getFile: vi.fn().mockResolvedValue(buffer) };
  const result = await resolveArticleDocumentContent(article, reader);
  expect(reader.getFile).toHaveBeenCalledWith(original.filePath);
  expect(result).toMatchObject({
    content: "**A bold example**\n\n*The original caption.*",
    document: original,
    documentError: null,
  });

  reader.getFile.mockClear();
  expect(await resolveArticleDocumentContent({ ...article, content: "Existing edit." }, reader))
    .toMatchObject({ content: "Existing edit.", document: null });
  expect(reader.getFile).not.toHaveBeenCalled();
  reader.getFile.mockResolvedValue(null);
  expect(await resolveArticleDocumentContent({ ...article, articleFilePath: null }, reader))
    .toMatchObject({ document: revised, documentError: "The Word attachment is unavailable." });
});

test("caption requests send the selected stored photo and draft text, and return a draft", async () => {
  const photo = await sharp({ create: { width: 24, height: 16, channels: 3, background: "#326346" } }).png().toBuffer();
  get.mockResolvedValueOnce({ id: "article", title: "Campus story", content: "Older text." })
    .mockResolvedValueOnce({ id: "photo", articleId: "article", attachmentType: "photo", filePath: "photos/one.png" });
  getFile.mockResolvedValue(photo);
  vi.stubEnv("OPENROUTER_API_KEY", "fixture-server-key");
  vi.stubEnv("OPENROUTER_CAPTION_MODEL", "test/vision");
  const provider = vi.fn(async (_url: string, _init: RequestInit) => Response.json({
    choices: [{ message: { content: "A suggested caption." } }],
  }));
  vi.stubGlobal("fetch", provider);
  const request = new Request("http://localhost/api/article-caption", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      articleId: "article", photoId: "photo", prompt: "Use one sentence.", draftContent: "Latest draft context.",
    }),
  });
  const response = await handleArticleCaption(request);
  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ caption: "A suggested caption." });
  expect(getFile).toHaveBeenCalledWith("photos/one.png");
  const [url, init] = provider.mock.calls[0];
  const payload = JSON.parse(String(init.body));
  expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
  expect(new Headers(init.headers).get("authorization")).toBe("Bearer fixture-server-key");
  expect(payload.model).toBe("test/vision");
  expect(payload.messages[1].content).toEqual([
    { type: "text", text: "Use one sentence." },
    { type: "text", text: JSON.stringify({ title: "Campus story", articleText: "Latest draft context." }) },
    { type: "image_url", image_url: { url: expect.stringMatching(/^data:image\/jpeg;base64,/) } },
  ]);
});

test("caption generation announces missing configuration before any photo read", async () => {
  vi.stubEnv("OPENROUTER_API_KEY", "");
  const response = await handleArticleCaption(new Request("http://localhost/api/article-caption", { method: "POST" }));
  expect(response.status).toBe(503);
  expect(get).not.toHaveBeenCalled();
});
