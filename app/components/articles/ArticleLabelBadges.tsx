export function ArticleLabelBadges({ labels }: { labels?: string[] }) {
  if (!labels?.length) return null;
  return (
    <div className="mt-1 flex flex-wrap gap-1">
      {labels.map((label) => (
        <span key={label} className="badge badge-info max-w-full">
          <span className="truncate" title={label}>{label}</span>
        </span>
      ))}
    </div>
  );
}
