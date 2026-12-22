# Editing pages in Issue Studio

Open **Publications → Design issue**. The **Pages** tab shows the issue as it will print. You can draft it, select anything on a page and compare choices before using one.

## From stories to a PDF

1. **Draft the issue** places every story it can across the page budget, around booked space and locked pages. Stories it cannot place are listed under the page with the reason.
2. Click anything on a page. The panel lists what that thing can be, each drawn with your own copy and photos:
   - **Headline**: looks, font (this one or every one), size, alignment, colour, width, and the printed wording for this issue
   - **Photo**: another photo, shape, crop, border, place and size, caption, remove. Drag a selected photo to move it in its frame
   - **Article text**: type settings, columns, length, pull quotes, and the text itself
   - **Byline, caption, pull quote, cover photo, cover story**: their own looks and wording
   - **Section**: layouts, looks, type, width and place, size, columns, and its words. See [Sections](#sections)
   - **Nothing selected**: layouts for the story, sections to add, the template library in all three styles, ad and feature pages, stories on the page, booked space, order and locking
3. The line under each choice says what it does: whether the text fits, empty lines, how much of a photo is cropped, its print resolution, and anything it changes on other pages.
4. **To fix** lists what would stop the PDF. Choosing "text does not fit" tries the ways to fit that story and shows the ones that work.
5. **Save and make the PDF** builds the saved issue in DesignCraft. The final line breaks and checks come from there.

6. **InDesign** downloads the same pages as an InDesign file with its fonts and pictures. See [InDesign](#indesign).

Undo and Redo cover every change since the page was opened. On a phone, choices open in a sheet under the page.

**Add stories**, above the page, searches every story in the system. See [Adding stories](#adding-stories). The menu beside it has facing pages, the type for drafts and **Draft again**.

**Plan** has the stories on the left, the pages as they would print in the middle, and the story or page you click on the right. **Proofs** holds release checks, finished files, the printer profile and the full DesignCraft editor.

## Adding stories

**Add stories** is in the plan, above the page and under it. It works the same in each place.

- With nothing typed it lists the stories that belong to no issue, approved ones first. Typing searches every story by title or author.
- **Add** assigns the story to this issue at once, for the whole system. Changes to the issue are saved first. **Undo**, in the message, puts it back.
- A story in another issue says which one. **Move here** asks before it takes the story out of that issue and off its pages.
- On a page, choose whether the story goes **onto the page in view** or gets a page later. If it does not fit there, **Find room** opens with the places where it does.

To take a story out, click it in the plan and choose **Take out of this issue**. Untick **Print in this issue** to keep it with the issue but off the pages.

## More stories than fit, or fewer

**Stories with no page**, under the page, lists what the draft could not place and why. It is there on every page, the cover included.

- **Find room** tries every page for one story and shows the ones that work: an open page, a page to share (keeping the photos, or keeping the type size), a long story set on fewer pages, or another story's place. Each says what it costs: the type size, photos left out, a story that comes off.
- **Add 4 pages** puts four open pages at the end, before a booked back page. **Hold for another issue** keeps the story assigned but out of this one. Turn it back on in the plan with **Print in this issue**.
- With space left over, **Add stories** lists approved stories that are in no issue, and each open page offers sections and ads.

Pages follow the plan. Leaving a story out opens its page and gives its cover line to another story. Unticking a photo lets the text take its space. A notice names the pages that were laid out again, and Undo brings them back.

The front cover prints three featured stories. Click one to choose another story or to word it for the cover. Page numbers follow the stories. A featured story with no page inside is listed in **To fix**.

The plan shows each story's status, its words, and how many stories are approved. **Checks** lists stories that are not approved, and **Proofs** counts them, open pages and stories with no page among the things that stop a release. A draft PDF can still be made.

## Sections

A section is a block of content that sets itself: president answers, an interview, events, people, a fact box, figures, a timeline, voices, letters, a list, steps, a poll, contributors, a callout, or one of your own. Choose **Add a section** with nothing selected. On a story page it goes beside the story, which makes room. On an open page it fills the page or shares it.

It has no fixed frames. It measures its words, then picks a layout, an arrangement and a size that fill the space it has. One question becomes a feature, two share the space, three can run as one across and two below. Add a question or change the width and it is set again in the same space.

**Space to fill** sets how deep it is: a quarter, a third, half, two thirds or all of the page. Without a choice it fills its page or, beside a story, what the story leaves. If the story runs over, the section gives some depth back. **Only what its words need** turns filling off. Words that need more than their share still get it.

- **Words**: type each entry, or paste them. `Q:` and `A:` lines, dated lines, `Yes 61%` and blocks with a blank line between them are read into entries. **Use its text** reads a story.
- **Layouts** adapt to the width. **Looks** are its box and rules. **Type** includes Salted for the heading or all of it.
- **Width and place** sets one, two or all columns. **Give it a page** and **Continue on another page** move it, or the entries that do not fit.
- **President answers** starts from the paper's own designs. See [Printed designs](#printed-designs).
- **Save this design for other issues** keeps the layout, look, type and heading for everyone, not the words.
- Sample wording, text that is too long and mistakes in layout code are listed under **To fix**.

### Printed designs

| Layout | Printed |
|---|---|
| **Torn paper** | Every issue of 2024–25: torn paper, squared paper, the mascot and slanted bubbles |
| **Press briefing** | October and November 2025: the podium, a raised hand and hand-drawn bubbles |
| **Taped notes** | December 2025: two notes on a taped-up photograph |

The artwork and bubble outlines come from the original pages (`tools/designcraft/extract-section-art.py`). Bubbles grow with their words and keep their corners, slant and tail. In one column the parts stack; across the page, exchanges run in two columns. Headings use Barlow Black, which stands in for Decalotype. The fonts are the printed ones only when **Type** is **As printed**.

The portrait menu has the three printed portraits. **To fix** asks you to check that the person shown gave the answers. For anyone else, choose a photo of theirs; a PNG with no background works best.

A section stays with its story when the layout changes or the issue is drafted again. Fixed library layouts have no room for one, and the choice says so before you use it.

### Layout code

**Layout code** shows the layout in use. Edit it and the page follows. A mistake is explained and the page keeps the last layout that worked.

```json
{ "stack": [
  { "use": "head" },
  { "each": { "choose": [
      { "row": [ { "text": "{title}", "as": "lead" }, { "text": "{body}" } ], "widths": [1, 2], "from": 300 },
      { "lines": [ { "text": "{title}", "as": "lead" }, { "text": "{topic}", "as": "meta" }, { "text": "{body}" } ] } ] },
    "columns": "auto", "min": 200 },
  { "use": "foot" }
] }
```

| Part | What it does |
|---|---|
| `text` | Words. `{title}` is an entry's field, `{n}` its number. `as` sets the kind of text; `font`, `size`, `leading`, `align`, `ink` and `caps` change it, and `accent` sets some of its words in another font or colour |
| `lines`, `flow` | Several texts in one frame; every entry as running text in columns |
| `stack`, `row` | One under another; side by side with `widths` (shares, or `"70pt"`) |
| `each` | The part once per entry. `"columns": "auto"` adds a column for every `min` points |
| `box` | A box: `fill`, `tint`, `stroke`, `radius`, `pad`, `line`, `tail`. `shape` draws a printed bubble, `grid` squared paper, `art` puts artwork behind it and `turn` tilts it |
| `art` | Artwork from the paper's pages: `mascot`, `podium`, `hand`, `tape`, `torn-paper`, `creases`. `with` puts words on it |
| `photo`, `bar`, `rule`, `space` | A photo, a bar drawn to a figure, a line, a gap |
| `choose` | The first part that suits |
| `use` | The section's `"head"` or `"foot"` |

Any part takes `from` and `to` (points of width) and `if` and `unless` (a field name). In an entry, `first` is true for the first one; `many` is true with three or more. `each` takes `"take": "first"` or `"rest"`. A `gap` below zero overlaps parts, and `front` keeps one on top. A photo with `stand` keeps its own shape. A new name in braces, such as `{topic}`, becomes a field to fill in.

## Fonts

Headlines, bylines, pull quotes, cover text and sections can use Salted, Caveat Brush, Barlow, Helvetica Neue, Source Serif, Source Sans or JetBrains Mono. Article text can use Source Serif or Helvetica, which have the bold and italic it needs. **Draft headlines** sets the headline font of the next draft.

The copy of Salted in this repository came with a licence for personal use only (`LICENSE-Salted.txt`). Buy or confirm a licence that covers a printed paper with advertising. Caveat Brush is the closest open face.

## InDesign

**InDesign** saves and composes the issue if it has changed, then downloads a ZIP with `issue.idml`, the PDF, `Document Fonts` and `Links`. Extract it, open `issue.idml` in InDesign and save a copy as INDD. Only InDesign itself can write INDD. Text stays editable and keeps its paragraph styles; sections arrive as ordinary frames named "OTE Section …". The same downloads are under **Proofs** for every earlier composition. Changes made in InDesign do not come back to these pages.

## What it does not do by itself

- It never shortens copy. Text that does not fit is reported.
- It does not approve stories, sign an issue off or mark its stories as published.
- It does not change locked pages or stories.
- A story that changed after it was placed needs **Use the current text** before the PDF. Stories on no page yet use their current text when drafted.
- Printed headlines, captions and crops belong to the issue. Only **Save to the article** changes the article.

## How it works

The page view sets type with [Pretext](https://github.com/chenglou/pretext) in the browser, using the open fonts DesignCraft embeds. DesignCraft balances whole paragraphs, so its line count can differ by a line or two. Drafts and suggested layouts therefore keep two lines free, or three across four or more columns.

| File in `public/designcraft/compiler/` | Purpose |
|---|---|
| `live-type.js`, `live-layout.js`, `hyphenate.js` | Fonts, styles, and setting text into the frames of a template |
| `layout-patterns.js`, `layout-composer.js` | Photo arrangements, and drawing a page from one for given stories |
| `live-issue.js` | The issue as an editable model: drafting, page moves, checks, and the saved recipe |
| `make-room.js` | Finding a page for one more story, adding and removing pages, and mending pages after a change in the plan |
| `element-variants.js` | The choices for each kind of thing, and trying one |
| `section-kinds.js`, `sections.js` | The kinds, layouts and looks of sections; the layout language; and setting one in a space |
| `section-art.js` | The printed artwork, portraits and bubble outlines |
| `live-sections.js` | Adding, moving, dividing and keeping sections in the issue |
| `type-choices.js` | The fonts an editor can choose |
| `live-engine.js` | Loads all of it in a browser |

`app/components/issue-studio/LivePages.tsx` is the screen. Pages are saved in the existing plan format, so the planner, server composition and revision history read them unchanged. Two-tone headlines (`emphasis`) work in the JavaScript compiler only. `compile-template.py` ignores them. It refuses a page with sections, which also need the JavaScript compiler. The frames of a section are saved with the page, so a later composition prints what the editor saw.

`public/designcraft/page-art/` holds the drawn parts of the house designs without text or page numbers. After changing that artwork, run `node tools/designcraft/render-page-art.mjs`.

## Checking a change

```bash
npx vitest run tests/live-pages.test.ts tests/live-sections.test.ts tests/make-room.test.ts
```

Compare the live setting with the engine, first for every arrangement and then for a whole randomly edited issue. Both take a folder with `issue.json` and its photos:

```bash
node tools/designcraft/check-live-layout.cjs --issue <folder>
```

```bash
node tools/designcraft/check-live-edits.cjs --issue <folder> --seed 3 --library
```

To use the interface without a Convex account, start the in-memory test backend with that folder, then the app. Everything is lost when the backend stops:

```bash
node tools/designcraft/local-test-backend.mjs --port 3999 --seed <folder>
```

```bash
CONVEX_URL=http://127.0.0.1:3999 CONVEX_SERVER_SECRET=local-test npm run dev
```

Set every kind of section in every layout, look and type, and build each in the engine. `--part 1/4` runs a quarter:

```bash
node tools/designcraft/check-sections.cjs --design ote-2025
```

Use sections, fonts, layout code and the InDesign download in a running studio:

```bash
node tools/designcraft/check-sections-interface.cjs --url <studio address> --device phone --indesign
```

Add stories from the plan and the page, move one from another issue and take one out. It makes its own stories in the test backend:

```bash
node tools/designcraft/check-plan-interface.cjs --url <studio address> --backend http://127.0.0.1:3999 --out <folder>
```

Walk an issue that has more stories than fit from the draft to the PDF. Use a scratch copy, because it saves:

```bash
node tools/designcraft/check-pipeline-interface.cjs --url <studio address> --out <folder> --pdf
```
