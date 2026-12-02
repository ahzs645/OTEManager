# DesignCraft web inside OTEManager

Use the browser editor for layout work, saving and PDF/IDML export. Staff do not install desktop DesignCraft or a local CLI. The DesignCraft web runtime from upstream commit `31e2697` is committed under `public/designcraft/editor/`: the pinned source plus an `add_font` export ([`packages/designcraft-web/add-font.patch`](../packages/designcraft-web/add-font.patch)) so fonts can be loaded into the editor, with its compressed WASM pieces, licences and provenance. It is served by the regular OTEManager build/Docker image, independently of Sites.

## Workflow

1. In Publications, choose DesignCraft ZIP, select articles/images and click **Open selected in DesignCraft**, or use **Import issue** in Utilities → DesignCraft.
2. Use **Plan & compose** to assign articles, choose a page recipe, save pages, or suggest an issue plan. The utility uses OTEManager’s own toolbar and a compact planner, with no separate archive or website navigation.
3. Click **Generate & edit**. It composes the saved issue (or the current page when no pages are saved), checks preflight, loads the document fonts and switches directly to the **Editor** tab. The editor fills the workspace. **Expand workspace** gives it the whole window.
4. **Downloads** contains the generated native, PDF, IDML and complete output ZIP. The editor’s **File** menu saves/exports subsequent edits; generated downloads remain the composition output. Preflight warnings remain visible in the utility’s status bar.
5. **Open document** accepts an existing `.idml` or `.designcraft` file, and **Fonts** loads faces on this device. Switching between Plan and Editor retains both sessions.

The utility’s React toolbar owns imports, document handoff, generation, downloads and expansion. The planner and the WebAssembly editor retain isolated browser contexts with a bounded, same-origin message bridge; the editor is a direct workspace panel rather than a nested editor inside the standalone planner site. The bridge accepts commands only from its parent and copies document/font buffers so reopening a generated document remains possible.

The standalone planner remains at `/designcraft/index.html`, with its archive and full reference material. The direct editor remains at `/designcraft/editor/index.html`. HTTPS or localhost is required for integrity checks and browser APIs.

## What is bundled, and what remains optional

| Component | Requirement |
|---|---|
| DesignCraft web 0.22.0 (`31e2697`) (+ `add_font`) | The editor downloads about 41 MB of compressed WASM on first use. |
| Existing IDML/native opening and editing | Browser only; no CLI installation. |
| Automatic selected-article recipe composition and server preflight | Configured `/api/designcraft/native` worker; see `designcraft-native-service.md`. This runs on the server, not staff machines. |
| Salted Regular | The supplied TrueType file is in `public/designcraft/assets/fonts/Salted-Regular.ttf`. The editor loads it automatically, and DesignCraft output includes it in Document Fonts. The font keeps its embedded copyright, and `LICENSE-Salted.txt` retains the previous distribution notice. |
| Helvetica Neue | The supplied faces in `public/designcraft/assets/fonts/house-fonts.json` load in the editor and are included in Document Fonts for OTE house designs. |
| Other original private fonts | Loaded by the server’s original2025 profile, and now into the editor too: choose them under **Fonts for the editor**, or they come with an original-font build (server bundle or browser composer). They stay on the device. |
| Standalone web editor | `public/designcraft/web-editor.zip`, also downloadable from the planner; serve it from HTTPS or localhost. |
| Raw Drive archives | Needed for historical audits, not for opening the bundled web editor. |

The server CLI, the headless compiler engine and the editor use the same DesignCraft commit (`31e2697`). Server outputs continue to use checked preflight. Browser editing/export should be checked in its own editor and freshly in Adobe/printer workflows (`tools/designcraft/check-print.py`, `check-idml.py`).

## Packaging and integrity

`packages/designcraft-web/build.sh` builds the pinned DesignCraft and craft-fonts sources with the OTE font patch. The vendoring script writes the WASM in individually hashed gzip pieces alongside its matching JavaScript and snippets. `editor/OTE-PROVENANCE.json` records the source revisions, build script and hashes of the patch, build archive and module. `tools/designcraft/package-web-editor.py` verifies each piece and the full module before packaging the standalone ZIP. The wrapper adds same-origin, bounded document and font handoff (`ote.designcraft.fonts` → `add_font`, at most 64 files), UI-ready messages that report font support, error/retry handling and gzip/hash checks. Source credentials are never included.

The template kit remains a separate compiler/recipe download. The regular Docker image bundles the editor and standalone ZIP; `Dockerfile.native` additionally installs the optional server composition tools. Existing `.env`/Convex/storage configuration is still needed to run OTEManager itself.

## Verification

`tools/designcraft/check-web-editor.cjs` loads the actual planner and WASM editor, opens a real compiled IDML with the composer unavailable, and tests the planner-to-editor handoff using intercepted API job status and actual real-CLI output bytes. Native `.designcraft` is preferred so labels, overrides, numbering and links stay intact; IDML is a fallback. The test records that transport boundary explicitly; it does not claim a fresh production-worker deployment. It also checks wrong-origin messages and invalid file rejection. The existing native service tests cover the real server compiler path.

Configure `REVIEW_URL`, `REVIEW_PLAYWRIGHT_MODULE`, `REVIEW_CHROMIUM`, `OTE_WEB_PROOF_DIR` and `OTE_WEB_QA_DIR` for another environment. The proof directory needs `issue.idml`, `issue.designcraft` and `safe-issue-recipe.zip`. `tools/designcraft/check-browser-compose.cjs` also loads a font into the editor (October 18: “Loaded 1 font file (1 new face)”). Adobe/printer approval remains outstanding.

[Committed integration evidence](designcraft-review/otemanager-web-editor-check.json) records the successful direct-file and generated-native handoff cases. Type checking, production build and all 45 application tests (including configured real-CLI cases) passed. OTEManager production deployment is a separate step.
