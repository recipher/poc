import type { RecordIdentity } from "./record-header";

/**
 * A record's profile, for `ProfileSplit`'s left pane when the User sees only
 * this one record: its name as the page's `h1` with its `badges`, the
 * `summary` line, its `details` stacked label over value, and its `actions`
 * below them. The same fields as `RecordHeader`, laid out narrow.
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
          <h1 className="text-2xl font-semibold">{title}</h1>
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
