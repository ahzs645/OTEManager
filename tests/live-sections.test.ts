import { readFileSync } from "node:fs";
import MarkdownIt from "markdown-it";
import { beforeAll, describe, expect, test } from "vitest";

// Sections are solved from measured text. A fixed-width canvas keeps these tests about decisions;
// tools/designcraft/check-sections.cjs compares every layout with the engine's own setting.
class Canvas {
  getContext() {
    return { font: "", letterSpacing: "0px", fontKerning: "auto", measureText(text: string) { const size = Number(/([\d.]+)px/.exec(this.font)?.[1] ?? 10); return { width: [...text].length * size * 0.47 }; } };
  }
}
/* eslint-disable @typescript-eslint/no-explicit-any */
const root = new URL("../public/designcraft/", import.meta.url), read = (path: string) => readFileSync(new URL(path, root), "utf8");
let I: any, V: any, L: any, S: any, tools: any, sources: any[], ctx: any;
const info = { title: "", volume: 31, number: 7, date: "2025-03-20", year: 2025 };
const open = () => I.openIssue({ state: { houseStyle: "ote-2025", pageBudget: 8, pages: [], reservations: [], plannerState: null, placements: sources.map((s) => ({ id: "p-" + s.id, articleId: s.id, pageIds: [], included: true, imageChoices: [] })) }, sources, info, tools });
const say = (n: number) => Array(n).fill("words").join(" ") + ".";
const qa = (n: number) => ({ ...S.newSection("president"), starter: undefined, content: { heading: "President answers", items: Array.from({ length: n }, (_, i) => ({ title: `Question ${i + 1}?`, body: say(40) })) } });
const errors = (model: any) => I.layoutIssue(model, tools).flatMap((p: any) => p.warnings).filter((w: any) => w.level === "error" && w.text !== "The cover has no photo").map((w: any) => w.text);
const groups = (model: any, pageId: string, frame: any = null) => V.variantGroups(model, tools, pageId, frame) as any[];
const choose = (model: any, pageId: string, key: string, frame: any = null) => { const item = groups(model, pageId, frame).flatMap((g) => g.items).find((i) => i.key === key); expect(item, key).toBeTruthy(); const o = V.tryVariant(model, tools, item, pageId, { sources }); expect(o.error).toBeUndefined(); return o; };

beforeAll(async () => {
  (globalThis as any).OffscreenCanvas = Canvas;
  const at = (path: string) => import(/* @vite-ignore */ new URL(path, root).href);
  const [pretext, { createLiveLayout }, { createHyphenator }] = await Promise.all([at("assets/pretext/rich-inline.js"), at("compiler/live-layout.js"), at("compiler/hyphenate.js")]);
  [I, V, L, S] = await Promise.all([at("compiler/live-issue.js"), at("compiler/element-variants.js"), at("compiler/live-sections.js"), at("compiler/sections.js")]);
  const library = JSON.parse(read("templates.json")), live = createLiveLayout({ pretext, markdownit: MarkdownIt, hyphenate: createHyphenator(read("assets/hyphenation/en-us.pat")), library });
  tools = { live, library, sizeOf: () => null, photoFields: (caption: string) => ({ caption, captionText: caption }) };
  sources = [5, 7, 4].map((n, i) => ({ id: `s${i}`, title: `A story about campus number ${i + 1}`, displayAuthor: "A Writer", content: Array(n).fill(say(60)).join("\n\n"), attachments: [] }));
  ctx = { live, library, design: "ote-2025", template: { kind: "custom", design: "ote-2025", slots: [] }, markdownit: MarkdownIt };
}, 30000);

describe("the layout language", () => {
  test("every ready layout opens in the editor, prints back and stays the same", () => {
    for (const key of Object.keys(L.SECTION_LAYOUTS)) {
      const code = S.layoutCode(key), result = S.readLayout(S.printLayout(code));
      expect(result.error, key).toBeUndefined();
      expect(result.code, key).toEqual(code);
    }
  });
  test("mistakes are explained", () => {
    expect(S.readLayout('{ "stack": [ { "txt": "{title}" } ] }').error).toMatch(/Did you mean “text”/);
    expect(S.readLayout('{\n "text": "{title}"\n "as": "lead" }').error).toMatch(/Line 3/);
    expect(S.readLayout('{ "row": [ { "text": "a" } ], "widths": [1, 2] }').error).toMatch(/one width for each/);
    expect(S.readLayout('{ "text": "a", "font": "comic" }').error).toMatch(/not one of the fonts/);
    expect(S.readLayout("[]").error).toBeTruthy();
  });
  test("a new name in the code becomes a field", () => {
    const section = { ...qa(1), code: '{ "each": { "lines": [ { "text": "{title}" }, { "text": "{room_number}" } ] } }' };
    expect(S.sectionFields(section).item.find((f: any) => f.key === "room_number")).toMatchObject({ label: "Room number" });
  });
});

describe("setting a section", () => {
  test("grows with what is added and changes with the width", () => {
    const at = (n: number, width: number) => S.solveSection(ctx, qa(n), width, { height: 5000 });
    expect(at(6, 211).height).toBeGreaterThan(at(3, 211).height);
    expect(at(6, 684).height).toBeLessThan(at(6, 211).height);
  });
  test("says when it does not fit, by how much", () => {
    const made = S.solveSection(ctx, qa(12), 211, { height: 200 });
    expect(made.ok).toBe(false);
    expect(made.need).toBeGreaterThan(200);
  });
  test("every layout keeps inside its frame at a column, two columns and a page", () => {
    for (const kind of L.SECTION_KINDS) for (const layout of kind.layouts) for (const width of [211, 447, 684]) {
      const made = S.solveSection(ctx, { ...S.newSection(kind.key), layout }, width, { height: 700 });
      expect(made.problem, `${kind.key}/${layout}/${width}`).toBeUndefined();
      const [frame, ...photos] = S.sectionSlots(made, [36, 40, 36 + width, 40 + made.height], "section-1", S.newSection(kind.key));
      expect(photos.length).toBeGreaterThanOrEqual(0);
      for (const part of frame.drawn.parts) if (part.rect) { expect(part.rect[0]).toBeGreaterThanOrEqual(35); expect(part.rect[2], `${kind.key}/${layout}/${width}`).toBeLessThanOrEqual(37 + width); }
    }
  });
});

describe("reading pasted text", () => {
  test("questions and answers", () => {
    expect(S.readEntries("Q: Will fees rise?\nA: No.\n\nNot this year.\n\nQ: Why?\nA: Budget.", "president")).toEqual([{ title: "Will fees rise?", body: "No.\n\nNot this year." }, { title: "Why?", body: "Budget." }]);
    expect(S.readEntries("**What do you study?**\n\nBiology.\n\n**And after?**\n\nWork.", "interview").map((e: any) => e.title)).toEqual(["What do you study?", "And after?"]);
  });
  test("polls, figures and events", () => {
    expect(S.readEntries("Yes 61%\nNo: 39", "poll")).toEqual([{ title: "Yes", value: "61%" }, { title: "No", value: "39%" }]);
    expect(S.readEntries("4,812 students voted\n$2.7M was spent", "numbers")[0]).toEqual({ value: "4,812", body: "students voted" });
    expect(S.readEntries("Mon 12: Open mic\nThu 15: Trivia", "events")).toEqual([{ value: "Mon 12", title: "Open mic" }, { value: "Thu 15", title: "Trivia" }]);
  });
});

describe("sections in an issue", () => {
  const drafted = () => I.draftIssue(open(), tools, { spreadOut: false }).model;
  const storyPage = (model: any) => model.pages.find((p: any) => p.template.kind !== "cover" && p.articleIds.length);
  const add = (model: any, pageId: string, section: any) => { const r = L.addSection(model, tools, pageId, section, { flowOf: I.flowOf, startsAt: I.startsFor(model, tools) }); expect(r.error).toBeNull(); return { model: r.model, frameId: r.frameId }; };

  test("a section beside a story survives a new layout, a longer run and another draft", () => {
    let model = drafted(); const page = storyPage(model), section = qa(2), id = page.articleIds[0], has = (m: any) => m.pages.flatMap(L.sectionsOn).filter((s: any) => s.section.id === section.id).length;
    ({ model } = add(model, page.id, section));
    expect(has(model)).toBe(1); expect(errors(model)).toEqual([]);
    const other = groups(model, page.id).find((g) => g.key === "layout")!.items.find((i: any) => !i.current);
    if (other) expect(has(V.tryVariant(model, tools, other, page.id, { sources }).model)).toBe(1);
    expect(has(I.runStory(model, tools, page.id, id, 1).model)).toBe(1);
    expect(has(I.draftIssue(model, tools).model)).toBe(1);
    const taken = I.placeStories(model, tools, page.id, []);
    expect(has(taken.model)).toBe(0); expect(taken.lost).toHaveLength(1);
  });
  test("a page of sections is kept by a new draft, and saves and reopens as it was", () => {
    let model = drafted(); const page = model.pages.find((p: any) => p.open), section = qa(4);
    ({ model } = add(model, page.id, section)); ({ model } = add(model, page.id, { ...qa(3), look: "tint" }));
    expect(L.isSectionPage(model.pages.find((p: any) => p.id === page.id))).toBe(true);
    expect(errors(model)).toEqual([]);
    expect(I.draftIssue(model, tools).model.pages.find((p: any) => p.pageNumber === page.pageNumber).template.sections.list).toHaveLength(2);
    const again = I.openIssue({ state: { houseStyle: "ote-2025", pageBudget: 8, reservations: [], placements: model.placements, pages: [], plannerState: JSON.parse(JSON.stringify(I.toRecipe(model))) }, sources, info, tools });
    expect(again.pages.find((p: any) => p.id === page.id).template).toEqual(JSON.parse(JSON.stringify(model.pages.find((p: any) => p.id === page.id).template)));
  });
  test("sample wording and sections that are too long stop the PDF; the rest can go to another page", () => {
    let model = drafted(); const [page, next] = model.pages.filter((p: any) => p.open);
    let frameId; ({ model, frameId } = add(model, page.id, S.newSection("events")));
    expect(errors(model).join()).toMatch(/sample wording/);
    model = I.settle(L.setContent(model, page.id, frameId, (c: any) => { c.items = Array.from({ length: 30 }, (_, i) => ({ value: `Day ${i}`, title: "An event", body: say(60) })); }), [page.id], tools);
    expect(errors(model).join()).toMatch(/too long for its space/); expect(errors(model).join()).not.toMatch(/sample/);
    const split = L.splitSection(model, tools, page.id, frameId, model.pages.find((p: any) => p.id === next.id)); model = I.settle(split.model, [page.id, next.id], tools);
    const [a, b] = [page.id, next.id].map((id) => model.pages.find((p: any) => p.id === id).template.sections.list[0].content.items.length);
    expect(a + b).toBe(30); expect(a).toBeGreaterThan(0);
    expect(I.layoutIssue(model, tools).find((p: any) => p.page.id === page.id).warnings.filter((w: any) => w.level === "error")).toEqual([]);
  });
  test("a mistake in saved code is reported on the page, not thrown", () => {
    let model = drafted(); const page = model.pages.find((p: any) => p.open); let frameId;
    ({ model, frameId } = add(model, page.id, qa(2)));
    model = I.settle(L.setSection(model, page.id, frameId, { code: "{" }), [page.id], tools);
    expect(errors(model).join()).toMatch(/layout code/);
  });
});

describe("fonts", () => {
  test("Salted and the other faces can be used for one headline or all of them, bylines, quotes and the cover", () => {
    const model = I.draftIssue(open(), tools).model, page = model.pages.find((p: any) => p.articleIds.length && p.template.kind !== "cover");
    const family = (m: any, id: string, role: string) => m.pages.find((p: any) => p.id === id).template.slots.find((s: any) => s.role === role);
    const one = choose(model, page.id, "head-font:salted", { role: "headline", articleIndex: 0, id: "headline-1" }).model;
    expect(family(one, page.id, "headline").chars.fontFamily).toBe("Salted");
    const all = choose(model, page.id, "head-font-all:salted", { role: "headline", articleIndex: 0, id: "headline-1" }).model;
    for (const p of all.pages.filter((x: any) => x.template.kind !== "cover")) for (const s of p.template.slots.filter((x: any) => x.role === "headline")) expect(s.chars.fontFamily).toBe("Salted");
    expect(family(choose(model, page.id, "byline-font:salted", { role: "byline", articleIndex: 0, id: "byline-1" }).model, page.id, "byline").style.fontFamily).toBe("Salted");
    const cover = model.pages[0], shown = I.layoutIssue(model, tools)[0].frames.find((f: any) => f.id === "cover-title-1"), titled = choose(model, cover.id, "cover-font:salted", shown).model;
    expect(titled.pages[0].template.slots.filter((s: any) => s.field === "featureTitle").map((s: any) => s.style.fontFamily)).toEqual(["Salted", "Salted", "Salted"]);
    expect(choose(titled, cover.id, "cover-font:house", { ...shown, slot: titled.pages[0].template.slots.find((s: any) => s.id === "cover-title-1") }).model.pages[0].template.slots.find((s: any) => s.field === "featureTitle").style.fontFamily).toBe("Helvetica Neue");
    const drafted = I.draftIssue(open(), tools, { style: { font: "salted" } }).model;
    expect(drafted.pages.flatMap((p: any) => p.template.slots).filter((s: any) => s.role === "headline" && s.chars?.fontFamily === "Salted").length).toBeGreaterThan(0);
  });
});
