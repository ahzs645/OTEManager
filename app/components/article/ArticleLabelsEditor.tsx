import { Combobox } from "~/components/Combobox";
import { useState } from "react";
import { Plus, X } from "lucide-react";
import { ARTICLE_LABEL_MAX_LENGTH, articleLabelKey } from "../../../shared/article-labels";
import { setArticleLabel } from "~/lib/mutations";

export function ArticleLabelsEditor({
  articleId,
  initialLabels,
  labelOptions,
}: {
  articleId: string;
  initialLabels?: string[];
  labelOptions: string[];
}) {
  const [labels, setLabels] = useState(initialLabels ?? []);
  const [createdLabels, setCreatedLabels] = useState<string[]>([]);
  const [showNewLabel, setShowNewLabel] = useState(false);
  const [newLabel, setNewLabel] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const assignedKeys = new Set(labels.map(articleLabelKey));
  const choices = [...new Set([...labelOptions, ...createdLabels])]
    .filter((label) => !assignedKeys.has(articleLabelKey(label)))
    .sort((a, b) => a.localeCompare(b));

  async function saveLabel(name: string, assigned: boolean) {
    setIsSaving(true);
    setError("");
    try {
      const result = await setArticleLabel({ data: { articleId, name, assigned } });
      if (!result.success) throw new Error(result.error);
      setLabels(result.labels);
      if (assigned && !labelOptions.includes(result.label)) {
        setCreatedLabels((current) => [...new Set([...current, result.label])]);
      }
      return true;
    } catch (error) {
      console.error("Could not save the article label:", error);
      setError("Couldn’t save the label. Try again.");
      return false;
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div
      className="space-y-2 border-t pt-3"
      style={{ borderColor: "var(--border-default)" }}
      role="group"
      aria-label="Article labels"
      aria-busy={isSaving}
    >
      <div className="text-xs font-medium" style={{ color: "var(--fg-muted)" }}>Labels</div>
      {labels.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {labels.map((label) => (
            <span key={label} className="badge badge-info max-w-full gap-1">
              <span className="truncate" title={label}>{label}</span>
              <button
                type="button"
                className="shrink-0 rounded p-0.5 hover:bg-[var(--accent-subtle)]"
                aria-label={`Remove ${label} label`}
                disabled={isSaving}
                onClick={() => saveLabel(label, false)}
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-center gap-2">
        <div className="relative min-w-0 flex-1">
          <Combobox
            aria-label="Add existing label"
            className="w-full"
            value=""
            placeholder="Add existing label…"
            disabled={isSaving || choices.length === 0}
            onChange={(label) => saveLabel(label, true)}
            options={choices.map((label) => ({ value: label, label }))}
          />
        </div>
        <button
          type="button"
          className="btn btn-secondary btn-sm shrink-0"
          aria-expanded={showNewLabel}
          disabled={isSaving}
          onClick={() => setShowNewLabel((open) => !open)}
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New label
        </button>
      </div>
      {showNewLabel && (
        <form
          className="flex items-center gap-2"
          onSubmit={async (event) => {
            event.preventDefault();
            if (newLabel.trim() && await saveLabel(newLabel, true)) {
              setNewLabel("");
              setShowNewLabel(false);
            }
          }}
        >
          <input
            className="input min-w-0"
            aria-label="New label name"
            placeholder="New label name"
            maxLength={ARTICLE_LABEL_MAX_LENGTH}
            value={newLabel}
            onChange={(event) => setNewLabel(event.target.value)}
            disabled={isSaving}
            autoFocus
          />
          <button type="submit" className="btn btn-primary btn-sm shrink-0" disabled={isSaving || !newLabel.trim()}>
            Add
          </button>
        </form>
      )}
      {error && <p className="text-xs" role="alert" style={{ color: "var(--status-error)" }}>{error}</p>}
    </div>
  );
}
