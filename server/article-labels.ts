import { STARTER_ARTICLE_LABELS, articleLabelKey } from "../shared/article-labels";
import { query } from "./convex";

export async function articleLabelOptions() {
  const labels = new Map<string, string>(
    STARTER_ARTICLE_LABELS.map((name) => [articleLabelKey(name), name]),
  );
  let cursor: string | null = null;
  do {
    const { names, nextCursor }: { names: string[]; nextCursor: string | null } =
      await query("getArticleLabelPage", { cursor });
    for (const name of names) {
      const key = articleLabelKey(name);
      if (!labels.has(key)) labels.set(key, name);
    }
    cursor = nextCursor;
  } while (cursor !== null);
  return [...labels.values()].sort((a, b) => a.localeCompare(b));
}
