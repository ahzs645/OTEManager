import { createHash, timingSafeEqual } from "node:crypto";
import { query } from "./convex";

const digest = (key: string) => createHash("sha256").update(key).digest();

export async function exportPayables({ key, ...scope }: { key: string; volumeId?: string; issueId?: string }) {
  const configured = process.env.OTE_PAYABLE_EXPORT_TOKEN;
  if (!configured || configured.length < 32) throw new Error("The payables export key has not been configured.");
  if (!timingSafeEqual(digest(key), digest(configured))) throw new Error("The payables export key is incorrect.");

  const getPage = (cursor: string | null) => query("getPayablesExportPage", { ...scope, cursor });
  type Page = Awaited<ReturnType<typeof getPage>>;
  const articles: Page["articles"] = [];
  let cursor: string | null = null;
  for (let pageNumber = 0; pageNumber < 200; pageNumber++) {
    const page = await getPage(cursor);
    articles.push(...page.articles);
    if (articles.length > 2000) throw new Error("Choose a volume or issue with at most 2,000 payable articles.");
    if (page.isDone) return { kind: "ote-payables", version: 1, currency: "CAD", articles } as const;
    cursor = page.continueCursor;
  }
  throw new Error("The export reached its scan limit. Ask the administrator to review the export scope.");
}
