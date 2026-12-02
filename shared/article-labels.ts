export const STARTER_ARTICLE_LABELS = ["Events", "Poems"] as const;
export const ARTICLE_LABEL_MAX_LENGTH = 64;

export function cleanArticleLabel(name: string) {
  return name.trim().replace(/\s+/g, " ");
}

export function articleLabelKey(name: string) {
  return cleanArticleLabel(name.normalize("NFKC")).toLowerCase();
}
