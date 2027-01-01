import type { RecordIdentity } from "./record-header";

/**
 * A record's name, badges, details and actions in a narrow column, for the left of
 * a `ProfileSplit`. Across a page or beside a list, use a `RecordHeader`, which
 * takes the same `RecordIdentity`.
 */
function RecordProfile({
  title,
  badges,
  actions,
  summary,
  details,
}: RecordIdentity) {
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="text-xl font-semibold">{title}</h2>
          {badges}
        </div>
        {summary && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            {summary}
          </div>
        )}
      </div>
      <dl className="flex flex-col gap-2 text-sm">
        {details.map((detail) => (
          <div key={detail.label} className="flex flex-col">
            <dt className="text-muted-foreground">{detail.label}</dt>
            <dd>{detail.value}</dd>
          </div>
        ))}
      </dl>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export { RecordProfile };
