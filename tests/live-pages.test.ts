import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { beforeAll, describe, expect, test, vi } from "vitest";
import { unlockedState } from "../app/components/issue-studio/state";

vi.setConfig({ testTimeout: 20000 });
import type { IssueStudioState } from "../shared/issue-studio";

// The live page tools measure with a canvas. A fixed-width stand-in keeps these tests about layout
// decisions; tools/designcraft/check-live-layout.cjs compares real measurements with the engine.
class Canvas {
  getContext() {
    return { font: "", letterSpacing: "0px", fontKerning: "auto", measureText(text: string) { const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10); return { width: [...text].length * size * 0.47 }; } };
  }
}
const root = new URL("../public/designcraft/", import.meta.url), read = (path: string) => readFileSync(new URL(path, root), "utf8");
let I: any, V: any, C: any, tools: any, sources: any[];
const info = { title: "", volume: 31, number: 7, date: "2025-03-20", year: 2025 };
const state = (extra: object = {}) => ({ houseStyle: "ote-2025", pageBudget: 16, pages: [], reservations: [], plannerState: null, placements: sources.map((s) => ({ id: "p-" + s.id, articleId: s.id, pageIds: [], included: true, imageChoices: s.attachments.map((a: any) => ({ attachmentId: a.id })) })), ...extra });
const open = (extra: object = {}) => I.openIssue({ state: state(extra), sources, info, tools });

beforeAll(async () => {
  (globalThis as any).OffscreenCanvas = Canvas;
  const at = (path: string) => import(/* @vite-ignore */ new URL(path, root).href);
  const [pretext, { createLiveLayout }, { createHyphenator }] = await Promise.all([at("assets/pretext/rich-inline.js"), at("compiler/live-layout.js"), at("compiler/hyphenate.js")]);
  [I, V, C] = await Promise.all([at("compiler/live-issue.js"), at("compiler/element-variants.js"), at("compiler/layout-composer.js")]);
  const library = JSON.parse(read("templates.json"));
  const live = createLiveLayout({ pretext, markdownit: MarkdownIt, hyphenate: createHyphenator(read("assets/hyphenation/en-us.pat")), library });
  tools = { live, library, sizeOf: (p: any) => (p ? { width: 2400, height: 1600 } : null), photoFields: (caption: string, credit?: string) => ({ caption: credit ? `${caption} · Credit: ${credit}` : caption, captionText: caption, ...(credit ? { credit } : {}) }) };
  const paragraph = "The student newspaper asked several people on campus what they would change, and wrote down what they said. ".repeat(4);
  sources = [6, 9, 3, 14, 5].map((n, i) => ({ id: `s${i}`, title: `A story about campus number ${i + 1}`, displayAuthor: "A Writer", content: Array(n).fill(paragraph).join("\n\n"), attachments: Array.from({ length: i % 3 }, (_, k) => ({ id: `s${i}-${k}`, attachmentType: "photo", filePath: `articles/s${i}/${k}.jpg`, originalFileName: `${k}.jpg`, caption: `Photo ${k}`, photoNumber: k + 1 })) }));
}, 30000);

describe("drafting an issue", () => {
  test("fills the page budget, places every story once and leaves no errors", () => {
    const { model, unplaced } = I.draftIssue(open(), tools);
    expect(unplaced).toEqual([]);
    expect(model.pages.map((p: any) => p.pageNumber)).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    expect(model.pages[0].template.kind).toBe("cover");
    for (const s of sources) expect(I.flowOf(model, s.id).length).toBeGreaterThan(0);
    expect(I.layoutIssue(model, tools).flatMap((p: any) => p.warnings).filter((w: any) => w.level === "error")).toEqual([]);
  });
  test("keeps booked space exactly where it was booked", () => {
    const reservations = [{ id: "ad", pageNumber: 3, rect: [36, 600, 684, 144], kind: "booked-ad" }];
    const { model } = I.draftIssue(open({ reservations }), tools), page = model.pages[2];
    expect(page.template.slots.find((s: any) => s.id === "studio-reservation-ad").rect).toEqual([36, 600, 720, 744]);
    for (const s of page.template.slots.filter((s: any) => s.role === "body")) expect(s.rect[3] <= 600 || s.rect[1] >= 744).toBe(true);
  });
  test("reports stories that cannot be placed instead of dropping them", () => {
    const { model, unplaced } = I.draftIssue(open({ pageBudget: 2 }), tools);
    expect(model.pages).toHaveLength(2);
    expect(unplaced.length).toBeGreaterThan(0);
    for (const u of unplaced) expect(u.reason).toBeTruthy();
    const placed = sources.filter((s) => I.flowOf(model, s.id).length).length;
    expect(placed + unplaced.length).toBe(sources.length);
  });
  test("leaves a locked page alone when drafting again", () => {
    const first = I.draftIssue(open(), tools).model, page = first.pages[3];
    const again = I.draftIssue({ ...first, locked: [page.id] }, tools).model;
    expect(again.pages.find((p: any) => p.id === page.id)).toEqual(page);
  });
  test("uses attached photos only for stories that never had a print choice and are on no page", () => {
    const placements = (state().placements as any[]).map((p) => ({ ...p, imageChoices: [], stale: true, sourceRevision: "a", currentSourceRevision: "b" }));
    const { model, notes } = I.freshenUnplaced(open({ placements }), sources, tools);
    expect(model.articles.get("s2").photos).toHaveLength(2);
    expect(model.placements.every((p: any) => !p.stale && p.sourceRevision === "b")).toBe(true);
    expect(notes.join()).toContain("photos");
  });
});

describe("choices for a selected thing", () => {
  test("every offered choice can be tried, and none changes a locked neighbour", () => {
    const { model } = I.draftIssue(open(), tools);
    let tried = 0;
    for (const set of I.layoutIssue(model, tools).slice(0, 6)) for (const frame of [null, ...set.frames.filter((f: any) => ["headline", "byline", "body", "photo", "caption"].includes(f.role)).slice(0, 5)]) for (const group of V.variantGroups(model, tools, set.page.id, frame)) {
      expect(new Set(group.items.map((i: any) => i.key)).size).toBe(group.items.length);
      for (const item of group.items.slice(0, 3)) { const outcome = V.tryVariant(model, tools, item, set.page.id, { sources, frameId: frame?.id }); tried++; expect(outcome.error ?? outcome.text).toBeTruthy(); }
    }
    expect(tried).toBeGreaterThan(100);
  }, 30000);
  test("says when a choice breaks another page or removes a story", () => {
    const { model } = I.draftIssue(open(), tools), page = model.pages.find((p: any) => p.articleIds.length === 1 && p.template.kind === "story" && I.flowOf(model, p.articleIds[0]).length === 1);
    const item = V.variantGroups({ ...model }, tools, model.pages.at(-1).id, null).find((g: any) => g.key === "pages").items[0];
    const outcome = V.tryVariant(model, tools, { ...item, edit: (m: any) => I.useLibraryPage(m, tools, page.id, "piece-custom") }, page.id, { sources });
    expect(outcome.text).toContain("off the pages");
    expect(outcome.ok).toBe(false); // sample wording must not print
  });
  test("photo crops reach the page that is drawn and saved", () => {
    const { model } = I.draftIssue(open(), tools), set = I.layoutIssue(model, tools).find((p: any) => p.pageNumber > 1 && p.frames.some((f: any) => f.role === "photo")), photo = set.frames.find((f: any) => f.role === "photo");
    const next = I.settle(V.setPhoto(model, set.page.id, photo.articleIndex ?? 0, photo.photoIndex, { zoom: 2, focus: { x: 0.2, y: 0.8 } }, photo.id), [set.page.id], tools);
    const saved = I.toRecipe(next).savedPages.find((p: any) => p.id === set.page.id).template.slots.find((s: any) => s.role === "photo" && s.photoIndex === photo.photoIndex);
    expect(saved).toMatchObject({ zoom: 2, focus: { x: 0.2, y: 0.8 } });
  });
  test("only offers alignments the engine accepts", () => {
    for (const look of C.BODY_LOOKS) expect(["left", "leftJustified", undefined]).toContain(look.body?.align);
  });
  test("cover text steps down until it fits, and page numbers keep to one line", () => {
    const { model } = I.draftIssue(open(), tools), long = model.placements.map((p: any) => ({ ...p, printHeadline: "A very long headline about many things that happened on campus this month and why they matter" }));
    const cover = I.coverPage(model, tools, model.pages[0].id, { templateId: "ote-2024-cover" });
    const next = I.settle(I.withArticles({ ...model, placements: long, pages: [cover.page, ...model.pages.slice(1)], cover: cover.cover }, sources, tools), [], tools);
    for (const f of I.layoutIssue(next, tools)[0].frames.filter((f: any) => f.slot?.cardPart === "number")) expect(f.count).toBe(1);
    const title = next.pages[0].template.slots.find((s: any) => s.field === "featureTitle"), house = tools.library.templates.find((t: any) => t.id === "ote-2024-cover").slots.find((s: any) => s.id === title.id);
    expect(title.style.size).toBeLessThan(house.style.size);
  });
  test("a sample or missing cover photo is flagged, and attached photos are offered for it", () => {
    const { model } = I.draftIssue(open(), tools), unchosen = I.withArticles({ ...model, cover: { ...model.cover, photoPath: I.SAMPLE_COVER }, placements: model.placements.map((p: any) => ({ ...p, imageChoices: [] })) }, sources, tools);
    const front = (m: any) => I.layoutIssue(m, tools)[0], errors = (m: any) => front(m).warnings.filter((w: any) => w.level === "error" && w.frame === "cover-photo").length, frame = front(unchosen).frames.find((f: any) => f.id === "cover-photo");
    expect(errors(model)).toBe(0);
    expect(errors(unchosen)).toBe(1);
    const groups = V.variantGroups(unchosen, tools, unchosen.pages[0].id, frame);
    expect(groups.map((g: any) => g.key)).toEqual(["cover-photo"]);
    const outcome = V.tryVariant(unchosen, tools, groups[0].items[0], unchosen.pages[0].id, { sources, frameId: frame.id });
    expect(errors(outcome.model)).toBe(0);
    expect(front(outcome.model).frames.find((f: any) => f.id === "cover-photo").photo).toBeTruthy();
  });
  test("feature pages start with sample wording that is flagged until it is edited", () => {
    const { model } = I.draftIssue(open(), tools), id = model.pages.at(-1).id, page = (m: any) => I.layoutIssue(m, tools).find((p: any) => p.page.id === id);
    const used = I.useLibraryPage(model, tools, id, "piece-interview"), sample = (m: any) => page(m).warnings.some((w: any) => /sample wording/.test(w.text));
    expect(sample(used)).toBe(true);
    const edited = I.setFeature(used, id, "piece-1", { body: "**Why?**\n\nBecause." });
    expect(sample(edited)).toBe(false);
    expect(page(edited).frames.some((f: any) => f.structured)).toBe(true);
  });
});

test("an unlock is saved before the changes it allows", () => {
  const saved = { pages: [{ id: "a", pageNumber: 2, locked: true, title: "Old" }, { id: "b", pageNumber: 3, locked: true }], placements: [], reservations: [] } as unknown as IssueStudioState;
  const next = { ...saved, pages: [{ id: "a", pageNumber: 2, locked: false, title: "New" }, { id: "b", pageNumber: 3, locked: true }] } as unknown as IssueStudioState;
  expect(unlockedState(saved, next)?.pages).toEqual([{ id: "a", pageNumber: 2, locked: false, title: "Old" }, { id: "b", pageNumber: 3, locked: true }]);
  expect(unlockedState(saved, saved)).toBeNull();
});
