import * as React from "react";

/** One of a record's details: its label, and its value. */
export interface RecordDetail {
  label: string;
  value: React.ReactNode;
}

/**
 * A record's identity, as its page shows it: its name, its `badges` (such as
 * the Archived badge), the `actions` the User may take, a muted `summary`
 * line of the facts that matter most, and its other `details`. Each App
 * picks its own fields; `RecordHeader` and `RecordProfile` lay them out.
 */
export interface RecordIdentity {
  title: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  summary?: React.ReactNode;
  details: RecordDetail[];
}

/**
 * The header of a record's page, shown above its tabs so it stays on every
 * tab: the record's name with its `badges` (such as the Archived badge) and
 * its `actions` on the right, a muted `summary` line of the facts that
 * matter most, spaced apart with no separators, and its other `details` as
 * a label/value list on a tinted panel, left out when there are none, for
 * a page that shows them on a tab instead. Each App picks its own fields.
 */
function RecordHeader({
  title,
  badges,
  actions,
  summary,
  details,
}: RecordIdentity) {
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-xl font-semibold">{title}</h2>
            {badges}
          </div>
          {summary && (
            <div className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              {summary}
            </div>
          )}
        </div>
        {actions}
      </div>
      {details.length > 0 && (
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-2 rounded-md bg-muted/40 p-3 text-sm">
          {details.map((detail) => (
            <React.Fragment key={detail.label}>
              <dt className="text-muted-foreground">{detail.label}</dt>
              <dd>{detail.value}</dd>
            </React.Fragment>
          ))}
        </dl>
      )}
    </header>
  );
}

export { RecordHeader };
