# Editing pages in Issue Studio

Open **Publications → Design issue**. The **Pages** tab shows the issue as it will print. You can draft it, select anything on a page and compare choices before using one.

## From stories to a PDF

1. **Draft the issue** places every story it can across the page budget, around booked space and locked pages. Stories it cannot place are listed under the page with the reason.
2. Click anything on a page. The panel lists what that thing can be, each drawn with your own copy and photos:
   - **Headline**: looks, size, alignment, colour, width, and the printed wording for this issue
   - **Photo**: another photo, shape, crop, border, place and size, caption, remove. Drag a selected photo to move it in its frame
   - **Article text**: type settings, columns, length, pull quotes, and the text itself
   - **Byline, caption, pull quote, cover photo, cover story**: their own looks and wording
   - **Nothing selected**: layouts for the story, the template library in all three styles, ad and feature pages, stories on the page, booked space, order and locking
3. The line under each choice says what it does: whether the text fits, empty lines, how much of a photo is cropped, its print resolution, and anything it changes on other pages.
4. **To fix** lists what would stop the PDF. Choosing "text does not fit" tries the ways to fit that story and shows the ones that work.
5. **Save and make the PDF** builds the saved issue in DesignCraft. The final line breaks and checks come from there.

Undo and Redo cover every change since the page was opened. On a phone, choices open in a sheet under the page.

**Plan** holds the page budget, stories, print photos and the page map. **Proofs** holds release checks, finished files, the printer profile and the full DesignCraft editor.

## What it does not do by itself

- It never shortens copy. Text that does not fit is reported.
- It does not change locked pages or stories.
- A story that changed after it was placed needs **Use the current text** before the PDF. Stories on no page yet use their current text when drafted.
- Printed headlines, captions and crops belong to the issue. Only **Save to the article** changes the article.

## How it works

The page view sets type with [Pretext](https://github.com/chenglou/pretext) in the browser, using the open fonts DesignCraft embeds. DesignCraft balances whole paragraphs, so its line count can differ by a line or two. Drafts and suggested layouts therefore keep two lines free.

| File in `public/designcraft/compiler/` | Purpose |
|---|---|
| `live-type.js`, `live-layout.js`, `hyphenate.js` | Fonts, styles, and setting text into the frames of a template |
| `layout-patterns.js`, `layout-composer.js` | Photo arrangements, and drawing a page from one for given stories |
| `live-issue.js` | The issue as an editable model: drafting, page moves, checks, and the saved recipe |
| `element-variants.js` | The choices for each kind of thing, and trying one |
| `live-engine.js` | Loads all of it in a browser |

`app/components/issue-studio/LivePages.tsx` is the screen. Pages are saved in the existing plan format, so the planner, server composition and revision history read them unchanged. Two-tone headlines (`emphasis`) work in the JavaScript compiler only. `compile-template.py` ignores them.

`public/designcraft/page-art/` holds the drawn parts of the house designs without text or page numbers. After changing that artwork, run `node tools/designcraft/render-page-art.mjs`.

## Checking a change

```bash
npx vitest run tests/live-pages.test.ts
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
