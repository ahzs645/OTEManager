# Issue Studio production in DesignCraft

DesignCraft is OTE’s production editor. New issues are laid out, checked and exported
from DesignCraft. The release files are the editable `.designcraft` document and
the reviewed PDF. Keep older Adobe packages as archive material.

## Compose and review an issue

1. Save the issue settings and page recipes in Issue Studio. Use **Refit saved
   pages** or **Find fitting layouts** when changes affect photos or copy.
2. Choose **Compose saved revision**. Attach the approved printer profile JSON
   when preparing a release. A draft can be composed without a profile.
3. Under **Saved history**, download the DesignCraft document and PDF proof for
   that revision. Review the pages visually and resolve print check blockers.
4. For freeform editing, open the document in DesignCraft and save an editable
   copy. Attach it in **Saved history** if it belongs with the issue. Reconcile
   edits with the issue recipe or archive the manual document before releasing a
   regenerated revision.

A saved layout is an estimate. A successful composition becomes **DesignCraft
checked** for that exact revision. The server keeps the revision, input hashes,
native document, PDF, preflight diagnostics, font package and compatibility
artifacts. Regenerate when source copy, artwork or layouts change.

A printer profile records trim dimensions and bleed in points, the required
page multiple and minimum effective image resolution. For example:

```json
{
  "pageWidthPoints": 756,
  "pageHeightPoints": 792,
  "bleedPoints": [0, 0, 0, 0],
  "pageMultiple": 4,
  "minImagePpi": 150
}
```

These are example values. Use the requirements supplied by the printer. Bleed
order is top, bottom, inside/left, outside/right. The release gate checks the
saved page budget, current copy, booked ad artwork, active manual documents,
preflight and the dimensions, bleed and effective image resolution recorded
for the exact PDF. Review color and any additional press requirements against
the exported PDF with the printer. The JSON does not install a custom ICC profile
or change page geometry.

The server composes synchronously with the bundled DesignCraft WebAssembly
engine and portable font profile. An interrupted job can leave a running
record; a deliberate retry requires a new idempotency key. An old proof without
the current DesignCraft print checks can still be downloaded. Recompose it with
the approved print profile for a new release.

## Manual document forks

A freely edited native document is a named fork with its source revision and artifact SHA-256. Keep its bytes and the source revision. Regeneration writes a different named artifact. `assertNativeForkWritable` prevents replacing an active fork; final release is blocked until an active differing fork is reconciled or explicitly archived. Do not reconcile by silently regenerating over the editor's document.

## Historical artwork retention

Stored files referenced by live layouts or immutable snapshots cannot be deleted or replaced with different bytes. Upload replacement media under a new path. Identical retries preserve the original storage identity. Snapshot metadata and hashes identify a source; retained bytes make that source reproducible. Backup/restore must include those retained paths as well as the plan records.

## Future issue workflow

| Task | Where editors can do it | What is retained |
| --- | --- | --- |
| Set the page budget, assign stories, choose photos, edit print captions and photo credits | Publications → Issue Studio | The issue plan and its saved revisions. Editorial source copy stays in the article record. |
| Reserve the back page, a vertical half-page, a quarter-page or a custom area | Issue Studio reservations | Page, position, size, artwork or placeholder, and the lock. A moved ad needs another composition. |
| Change the cover image, crop focus, cover text and featured stories | DesignCraft → Cover options | The cover settings and stored artwork with the saved page recipe. Exact source-specific frame changes are retained as part of that recipe. |
| Add President Answers, events, polls and other sections, or design one | Pages → Add a section | The words with the issue plan. A saved design is shared by every issue. |
| Use the older fixed Contribute or President Answers blocks | DesignCraft → Reusable sections | Built-in templates ship with the application. Custom shared templates are stored on the server. Each saved placement keeps its own input values and artwork. |
| Apply newspaper typography and flow text around photos and reservations | DesignCraft planning and composition | The selected house style, frames and reading order. The current default article body is 10 pt. The composer applies print typography when it reads the article. |
| Download the production files | Saved history → completed DesignCraft composition | The editable DesignCraft document, PDF proof, fonts and preflight results for that exact revision. |
| Save a DesignCraft edit centrally | Saved history → Attach edited DesignCraft document | The uploaded file is a versioned manual document linked to the source revision. Freeform edits stay in that document until an editor updates the recipe to match. |

Issue Studio saves revisions and compositions in Convex. Composition artifacts and
artwork are stored separately by file path and content hash. A Git release ships
engine and UI code, built-in recipes and scripts. It does not publish a new issue
revision or transfer the publication files in the server's storage.

Editors who want to finish in InDesign can download the issue from **Pages** or
**Proofs**; see [InDesign](ISSUE-STUDIO-PAGES.md#indesign). Historical InDesign
files and reports remain in storage. Studio’s production checks use DesignCraft
and the recorded PDF.

The March-style President portrait and cards used in Issue 4, specific cover
frame offsets, and one-off photo orientation adjustments belong to their saved
issue recipe and artwork. They are available to reproduce that revision. A
future issue can use the built-in President Answers preset or define a shared
section, but the March-style portrait treatment needs its own preset before it
can be inserted with one click.

Caption drafting has a separate Settings panel. A personal OpenRouter key uses
an encrypted browser cookie, and the selected model and prompt use browser
preferences. A configured server key is a deployment secret. These settings are
separate from print captions and credits saved in the issue plan.
