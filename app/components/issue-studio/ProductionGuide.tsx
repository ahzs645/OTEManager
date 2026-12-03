export function ProductionGuide() {
  return (
    <details className="studio-guide">
      <summary>DesignCraft production guide</summary>
      <div className="studio-guide-body">
        <p>
          Plan, preview, edit, and export your issue in DesignCraft. Use the
          editable <code>.designcraft</code> document and the reviewed PDF as your
          production files.
        </p>
        <div className="studio-guide-columns">
          <section>
            <h2>Plan and save the issue</h2>
            <ol>
              <li>
                <strong>Set up the issue.</strong> In <strong>Issue map</strong>,
                set the page budget and house style. Add stories and set their
                priority, allowed pages, or placement locks. Use{" "}
                <strong>Refresh sources</strong> and <strong>Use current source</strong>{" "}
                to bring updated copy into a saved placement.
              </li>
              <li>
                <strong>Reserve ads.</strong> Choose a page and add a quarter-page,
                vertical half-page, bottom, side, or full-page ad. Use{" "}
                <strong>Reserve back page for an ad</strong> to set aside the last
                page. Add a placeholder, upload artwork when it arrives, and use{" "}
                <strong>Keep position</strong> to lock it. For an unlocked ad, use{" "}
                <strong>Find room for this ad</strong> to see which pages keep more
                room for copy.
              </li>
              <li>
                <strong>Choose print images.</strong> With the designer closed,
                select a story to choose its images and edit print captions and
                credits. In the planner, choose the photo for each frame and toggle{" "}
                <strong>Show caption</strong> and <strong>Show credit</strong>{" "}
                independently. Set a focal point for crops or use{" "}
                <strong>Fit entire artwork</strong> for posters and logos.
              </li>
              <li>
                <strong>Lay out the pages.</strong> Open the designer and use{" "}
                <strong>Suggest issue plan</strong> for placements and continuations,{" "}
                <strong>Find fitting layouts</strong> for page alternatives, or{" "}
                <strong>Refit saved pages</strong> after changes.{" "}
                <strong>Fit layouts to the photos</strong> lets image shape guide
                the layout. The house default is 10 pt serif article body in the
                composed issue, with the original article kept intact.
              </li>
              <li>
                <strong>Set the cover and recurring sections.</strong> Under{" "}
                <strong>Cover options</strong>, set the date, issue and volume,
                cover line, featured stories, photo, and crop focus. Use{" "}
                <strong>Reusable sections</strong> to add Contribute with editable
                text and QR artwork, insert President Answers, or define a shared
                template with your own inputs.
              </li>
              <li>
                <strong>Save your work.</strong> Click{" "}
                <strong>Save page in issue plan</strong> after editing a page,
                then <strong>Save issue</strong> to record the layout and artwork
                on the server.
              </li>
            </ol>
          </section>
          <section>
            <h2>Preview, edit, and export</h2>
            <ul>
              <li>
                <strong>Preview a page.</strong> Use <strong>Layout preview</strong>{" "}
                in <strong>Plan &amp; compose</strong> while adjusting the recipe.
              </li>
              <li>
                <strong>Generate a quick proof.</strong> Click{" "}
                <strong>Generate &amp; edit</strong> to open the composed issue in
                the editor. Use <strong>Downloads</strong> to get the generated PDF
                and editable DesignCraft document.
              </li>
              <li>
                <strong>Keep freeform edits.</strong> Save the document and export
                its PDF from the editor’s <strong>File</strong> menu. In{" "}
                <strong>Saved history</strong>, use{" "}
                <strong>Attach edited DesignCraft document</strong> to keep a
                separate editable version with the issue. Update the saved page
                recipes if those changes should carry into a future composition.
              </li>
              <li>
                <strong>Record a checked proof.</strong> Click{" "}
                <strong>Compose saved revision</strong>, then download the
                DesignCraft document, PDF proof, and preflight report from{" "}
                <strong>Saved history</strong>. For release, add the approved
                printer profile JSON, resolve the release checks, and review the
                exact PDF you’ll send to the printer.
              </li>
            </ul>
          </section>
        </div>
      </div>
    </details>
  );
}
