# Issue Studio production checks

Issue Studio keeps editable issue choices and immutable revision snapshots. A saved layout is an **estimate**. It becomes **DesignCraft checked** only after a successful composition of that exact revision, with complete copy and recorded source, media, template, fonts, print-profile and engine identities. **Adobe verified** additionally requires a matching Adobe report for the exact input and IDML bytes. A change to the revision makes earlier results stale.

The shared production guard in `shared/issue-studio-production.ts` rejects final release when booked advertisement artwork is pending, included stories are unplaced or stale, the saved pages do not fill the fixed budget, composition evidence is incomplete, Adobe evidence differs from the composed bytes, preflight reports problems, printer requirements differ, or an active manual fork remains unreconciled. Drafts and source snapshots remain available when release is blocked. The server must run this guard at its final-output boundary; a browser label is not an authorization check.

Composition requests are persisted inputs, not evidence of completed composition. A queued job must never be presented as a checked document. The `/api/issue-studio/$issueId/compose` request claims its saved job transactionally and composes synchronously in Node with the real packaged WebAssembly engine. It stores exact source, templates, assets, fonts and engine provenance; immutable native output, proof PDF, IDML and font package; and real preflight diagnostics. It supports the bundled portable font profile. Proprietary uploaded font scopes and rebuilding preserved pages against an existing native base require separate integration. This is a synchronous request runner, with no unattended worker or automatic retry after process interruption; a process interruption can leave a recorded running job for operational review. A deliberately retried failed composition needs a new idempotency key. It does not claim Adobe service access. Importing a report is operator-supplied evidence; it is not cryptographically signed proof that Adobe ran. Do not accept a client-supplied `adobeInDesignTested` boolean as a substitute.

## Desktop Adobe handoff

The initial bridge is an operator-run desktop InDesign script. It preserves the incoming IDML and writes a separate native document. It does not overwrite an existing INDD or alter the editor's open document. It checks fonts, links, story overflow, raster effective resolution, page dimensions/count, bleed, the document CMYK profile and an explicitly installed Adobe preflight profile. It saves diagnostics even when checks find production problems. An unknown preflight DOM response stops the bridge.

Prepare a publisher-approved profile, for example:

```json
{
  "pageWidthPoints": 756,
  "pageHeightPoints": 792,
  "bleedPoints": [9, 9, 9, 9],
  "pageMultiple": 4,
  "preflightProfile": "OTE Press",
  "colorProfile": "Printer supplied CMYK profile name",
  "minImagePpi": 300
}
```

These numbers are examples, not OTE's confirmed printer requirements. Bleed order is top, bottom, inside/left, outside/right. The approved Adobe preflight profile must include the publisher's font, link, overset, color, resolution and print requirements. The separate profile equality check does not inspect the configuration of an Adobe profile with the same name; keep the approved profile installation under editorial control.

1. Select the approved print profile before composing the saved revision. Download its IDML, input/provenance and `document-fonts.zip`. The generated PDF is a proof and is not asserted to satisfy a printer's final PDF standard. Install the exact packaged fonts, linked artwork if needed, CMYK profile and approved preflight profile on the InDesign workstation. Engine-preflight failure keeps source and draft artifacts and blocks proof/IDML output; source acceptance or reservation mismatches fail before composition.
2. Create a fresh, empty output directory. Prepare the desktop script with Node 24:

   ```sh
   node tools/designcraft/adobe-validation.mjs prepare /absolute/issue.idml INPUT_SHA256 /absolute/print-profile.json /absolute/new-output-directory
   ```

3. In desktop InDesign, run the generated `run-adobe-validation.jsx` from the Scripts panel. It opens the IDML, recomposes it, runs checks and writes `validated.indd` plus `adobe-checks.json` in the output directory. It does not automatically relink missing files or substitute fonts. Missing resources remain visible failures.
4. Bind the report to actual source/native bytes:

   ```sh
   node tools/designcraft/adobe-validation.mjs finalize /absolute/new-output-directory
   ```

   This verifies the IDML still matches its prepared digest, hashes the saved INDD, validates the report contract, and writes `adobe-validation.json`. It refuses to overwrite an earlier report. Final release must still compare that report with the exact saved composition and approved print profile.
5. Upload the validated INDD through Issue Studio's native-fork upload and import `adobe-validation.json` with the same print profile against the completed composition job. The server verifies the uploaded INDD digest and exact IDML/input identity, records immutable report evidence, and recomputes release readiness. Reports are operator evidence and are not signed by Adobe. Changing the print profile requires another composition.
6. Open representative approved native documents and visually inspect typography, crops, continuations, references and intended page design. Print-profile approval and visual editorial approval are separate from machine checks. Generate the printer's final PDF using the publisher's approved Adobe export settings.

The ExtendScript bridge has not been executed in Adobe in this cloud workspace. Its DOM result handling must be confirmed on the team's recorded desktop InDesign version before production use. It does not claim INDT creation, PDF-export verification, hosted InDesign API support, or InDesign Server deployment. Those remain separate production integrations.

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
| Use Contribute or President Answers, and define reusable text inputs | DesignCraft → Reusable sections | Built-in templates ship with the application. Custom shared templates are stored on the server. Each saved placement keeps its own input values and artwork. |
| Apply newspaper typography and flow text around photos and reservations | DesignCraft planning and composition | The selected house style, frames and reading order. The current default article body is 10 pt. The composer applies print typography when it reads the article. |
| Download the files for Adobe | Saved history → completed composition → Download InDesign handoff | A ZIP for that exact revision with the recorded IDML, proof, graphic files, fonts and identity hashes. The IDML is unchanged from the composition. |
| Save a desktop edit centrally | Saved history → Attach saved manual document | The uploaded INDD is a versioned manual document linked to the source revision. Freeform Adobe edits stay in that document until an editor updates the recipe to match. |

Issue Studio saves revisions and compositions in Convex. Composition artifacts and
artwork are stored separately by file path and content hash. A Git release ships
engine and UI code, built-in recipes and scripts. It does not publish a new issue
revision or transfer the publication files in the server's storage.

The browser handoff assembles the Adobe inputs from a recorded job. Adobe desktop
still creates the native INDD, checks font availability and links, and exports the
printer PDF. A file made locally is only on that workstation until it is attached
to the issue. To automate the rest, finish the desktop bridge so it can open a
downloaded handoff, resolve compatible fonts and artwork, package the INDD, and
upload the package and validation report against the same revision. The existing
report tool uses the recorded input and IDML hashes as the binding to that job.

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
