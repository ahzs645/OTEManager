import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { beforeAll, describe, expect, test, vi } from "vitest";

vi.setConfig({ testTimeout: 30000 });
class Canvas {
  getContext() {
    return { font: "", letterSpacing: "0px", fontKerning: "auto", measureText(text: string) { const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10); return { width: [...text].length * size * 0.47 }; } };
  }
}
/* eslint-disable @typescript-eslint/no-explicit-any */
const root = new URL("../public/designcraft/", import.meta.url), read = (path: string) => readFileSync(new URL(path, root), "utf8");
let I: any, V: any, R: any, tools: any;
const say = (n: number) => Array(n).fill("words").join(" ") + ".";
/** Paragraphs of 60 words, and photos, for each story. */
const make = (stories: [number, number][], budget: number, extra: any = {}) => {
  const sources = stories.map(([n, photos], i) => ({ id: `s${i}`, title: `Campus story number ${i + 1}`, displayAuthor: "A Writer", content: Array(n).fill(say(60)).join("\n\n"), attachments: Array.from({ length: photos }, (_, k) => ({ id: `p${i}-${k}`, attachmentType: "photo", filePath: `media/p${i}-${k}.jpg`, originalFileName: `p${i}-${k}.jpg`, caption: "A caption", mimeType: "image/jpeg", fileSize: 1000 })) }));
  const state = { houseStyle: "ote-2025", pageBudget: budget, pages: [], reservations: [], plannerState: null, placements: sources.map((s) => ({ id: "p-" + s.id, articleId: s.id, pageIds: [], included: true })), ...extra };
  return { sources, model: I.draftIssue(I.openIssue({ state, sources, info: { title: "", volume: 31, number: 7, date: "2025-03-20", year: 2025 }, tools }), tools, { spreadOut: false }).model };
};
const errors = (model: any) => I.layoutIssue(model, tools).flatMap((p: any) => p.warnings.filter((w: any) => w.level === "error" && !/cover (has no|shows a|photo)/i.test(w.text)).map((w: any) => w.text));
const waiting = (model: any) => [...model.articles.keys()].filter((id: any) => !I.flowOf(model, id).length) as string[];

beforeAll(async () => {
  (globalThis as any).OffscreenCanvas = Canvas;
  const at = (path: string) => import(/* @vite-ignore */ new URL(path, root).href);
  const [pretext, { createLiveLayout }, { createHyphenator }] = await Promise.all([at("assets/pretext/rich-inline.js"), at("compiler/live-layout.js"), at("compiler/hyphenate.js")]);
  [I, V, R] = await Promise.all([at("compiler/live-issue.js"), at("compiler/element-variants.js"), at("compiler/make-room.js")]);
  const library = JSON.parse(read("templates.json")), live = createLiveLayout({ pretext, markdownit: MarkdownIt, hyphenate: createHyphenator(read("assets/hyphenation/en-us.pat")), library });
  tools = { live, library, sizeOf: () => ({ width: 2400, height: 1600 }), photoFields: (caption: string) => ({ caption, captionText: caption }) };
}, 30000);

describe("more stories than fit", () => {
  test("a waiting story is offered pages it fits on, and every offer that fits really does", () => {
    const { model, sources } = make([[11, 1], [11, 1], [5, 1], [12, 1], [4, 1]], 4), [id] = waiting(model);
    expect(id).toBeTruthy();
    const tried = R.roomOptions(model, tools, id).map((o: any) => ({ ...o, out: V.tryVariant(model, tools, o, o.pageId, { sources }) })), good = tried.filter((o: any) => o.out.ok);
    expect(good.length).toBeGreaterThan(0);
    for (const o of good) { expect(waiting(o.out.model), o.label).not.toContain(id); expect(errors(o.out.model), o.label).toEqual([]); }
    // Taking another story's place says so.
    const swap = good.find((o: any) => o.key.startsWith("room-swap-")); expect(swap.out.text).toMatch(/off the pages/);
  });
  test("what it took is said: smaller type, or photos left out", () => {
    const { model } = make([[7, 1], [6, 1]], 3), page = model.pages.find((p: any) => p.articleIds.includes("s0") && p.template.kind !== "cover");
    const results = ["photos", "type"].map((keep) => I.placeStories(model, tools, page.id, ["s0", "s1"], { keep }));
    for (const r of results) if (!r.error) expect(errors(r.model)).toEqual([]);
    const photos = results.map((r) => r.model.pages.find((p: any) => p.id === page.id).template.photoCount);
    expect(results[0].error).toBeNull(); expect(photos[0]).toBeGreaterThanOrEqual(photos[1]);
    if (photos[0] < 2) expect(results[0].note).toMatch(/left out/);
  });
  test("a story over two pages can give one back", () => {
    const { model } = make([[9, 1], [6, 0]], 3), start = model.pages.find((p: any) => p.pageNumber === 2);
    const two = I.runStory(I.placeStories(model, tools, start.id, ["s0"]).model, tools, start.id, "s0", 2);
    if (two.error) return expect(two.error).toMatch(/does not fill|already has/);
    const option = R.roomOptions(two.model, tools, "s1").find((o: any) => o.key.startsWith("room-less-")), made = option.edit(two.model);
    expect(made.error).toBeNull(); expect(I.flowOf(made.model, "s0")).toHaveLength(1); expect(I.flowOf(made.model, "s1")).toHaveLength(1);
  });
  test("four more pages are added, and a booked back page stays last", () => {
    const back = { id: "ad", pageNumber: 4, rect: [0, 0, 756, 792], kind: "booked-ad", artworkStatus: "pending" }, { model } = make([[5, 0]], 4, { reservations: [back] });
    const { model: more, error } = R.addPages(model, tools);
    expect(error).toBeNull(); expect(more.pageBudget).toBe(8); expect(more.pages.map((p: any) => p.pageNumber)).toEqual([1, 2, 3, 4, 5, 6, 7, 8]);
    expect(more.reservations[0].pageNumber).toBe(8); expect(more.pages[7].id).toBe(model.pages[3].id); expect(new Set(more.pages.map((p: any) => p.id)).size).toBe(8);
    const fewer = R.removeOpenPages(more, tools, 4); expect(fewer.error).toBeNull(); expect(fewer.model.pageBudget).toBe(4); expect(fewer.model.reservations[0].pageNumber).toBe(4);
  });
  test("a held story leaves the issue and can come back", () => {
    const { model, sources } = make([[5, 0], [5, 0]], 4), held = R.holdStory(model, tools, "s0");
    expect(held.error).toBeNull(); expect(held.model.articles.has("s0")).toBe(false); expect(held.model.placements.find((p: any) => p.articleId === "s0").included).toBe(false);
    expect(I.withArticles(I.editPlacement(held.model, "s0", { included: true }), sources, tools).articles.has("s0")).toBe(true);
  });
  test("why a story was left out is still known after saving", () => {
    const { model, sources } = make([[12, 1], [12, 1], [12, 1], [12, 1]], 3), plannerState = I.toRecipe(model);
    expect(model.unplaced.length).toBeGreaterThan(0);
    expect(I.openIssue({ state: { houseStyle: "ote-2025", pageBudget: 3, pages: [], reservations: [], placements: model.placements, plannerState }, sources, tools }).unplaced).toEqual(model.unplaced);
  });
});

describe("pages after a change in the plan", () => {
  const without = (model: any, id: string) => { const articles = new Map(model.articles); articles.delete(id); return { ...model, articles, pages: model.pages.map((p: any) => ({ ...p, articleIds: p.articleIds.filter((x: string) => x !== id) })) }; };
  test("a page that lost its story opens up, and the cover takes another", () => {
    const { model } = make([[9, 1], [9, 1], [9, 1], [9, 1]], 6), id = model.pages[0].articleIds[0], broken = without(model, id), page = I.flowOf(model, id)[0];
    expect(R.brokenPages(broken).lost).toContain(page); expect(errors(broken).join()).toMatch(/no story/);
    const { model: mended } = R.mendPages(broken, tools);
    expect(mended.pages.find((p: any) => p.id === page).open).toBe(true); expect(R.brokenPages(mended)).toEqual({ lost: [], bare: [] }); expect(errors(mended)).toEqual([]);
    expect(mended.pages[0].articleIds).toHaveLength(model.pages[0].articleIds.length);
  });
  test("a photo unticked in the plan closes up", () => {
    const { model } = make([[7, 1]], 3), page = model.pages.find((p: any) => p.template.photoCount && p.template.kind !== "cover"), article = model.articles.get("s0");
    const bare = { ...model, articles: new Map([["s0", { ...article, photos: [] }]]) };
    expect(R.brokenPages(bare).bare).toEqual([page.id]);
    const { model: mended } = R.mendPages(bare, tools), slots = mended.pages.find((p: any) => p.id === page.id).template.slots;
    expect(slots.filter((s: any) => s.role === "photo" && !s.asset)).toHaveLength(0); expect(R.brokenPages(mended).bare).toEqual([]);
  });
  test("a cover story with no page inside is an error that opens its line", () => {
    const { model } = make([[9, 1], [9, 1], [9, 1]], 6), id = model.pages[0].articleIds[0], page = I.flowOf(model, id)[0], { model: off } = I.placeStories(model, tools, page, []);
    const w = I.layoutIssue(off, tools)[0].warnings.find((x: any) => /is on no page inside/.test(x.text));
    expect(w).toMatchObject({ level: "error" }); expect(w.frame).toBeTruthy();
  });
});
