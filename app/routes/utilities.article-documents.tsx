import { createFileRoute, Link } from "@tanstack/react-router";
import { createServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { Button, LoadingSpinner, Section } from "~/components/Layout";

const importPage = createServerFn({ method: "POST" })
  .inputValidator((cursor: string | null) => {
    if (cursor !== null && typeof cursor !== "string") throw new Error("Invalid import cursor.");
    return cursor;
  })
  .handler(async ({ data }) => {
    const { importArticleDocumentPage } = await import("../../server/import-article-documents");
    return importArticleDocumentPage(data);
  });

export const Route = createFileRoute("/utilities/article-documents")({
  component: ArticleDocumentsPage,
});

type Failure = { articleId: string; title: string; error: string };
type ImportResult = { scanned: number; imported: number; failures: Failure[] };

function ArticleDocumentsPage() {
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ImportResult>();
  const [error, setError] = useState("");

  async function runImport() {
    setRunning(true);
    setError("");
    setResult(undefined);
    let cursor: string | null = null;
    let scanned = 0;
    let imported = 0;
    const failures: Failure[] = [];
    try {
      do {
        const page: ImportResult & { nextCursor: string | null } = await importPage({ data: cursor });
        scanned += page.scanned;
        imported += page.imported;
        failures.push(...page.failures);
        setResult({ scanned, imported, failures: [...failures] });
        cursor = page.nextCursor;
      } while (cursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The import stopped. You can run it again.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="page-container">
      <Link className="text-sm" to="/utilities">← Utilities</Link>
      <div className="mt-4">
        <Section title="Import article text from Word">
          <p className="text-sm mb-4" style={{ color: "var(--fg-muted)" }}>
            Fill empty article bodies from their .docx attachments. OTEManager uses the original submission when it can identify it and otherwise uses the most recent manuscript.
          </p>
          <Button onClick={runImport} disabled={running} variant="primary">
            {running && <LoadingSpinner size="sm" />}
            {running ? "Importing…" : "Import missing article text"}
          </Button>
          {result && (
            <p className="text-sm mt-4" role="status">
              {result.scanned} articles checked · {result.imported} imported · {result.failures.length} need review
            </p>
          )}
          {error && <p className="text-sm mt-4" role="alert">{error}</p>}
          {result?.failures.length ? (
            <ul className="mt-4 space-y-2 text-sm">
              {result.failures.map((failure) => (
                <li key={failure.articleId}>
                  <Link to="/article/$articleId" params={{ articleId: failure.articleId }} className="underline">{failure.title}</Link>
                  <span style={{ color: "var(--fg-muted)" }}> — {failure.error}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </Section>
      </div>
    </div>
  );
}
