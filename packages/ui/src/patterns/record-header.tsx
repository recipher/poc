import * as React from "react";

import { cn } from "../lib/utils";

export interface RecordDetail {
  label: string;
  value: React.ReactNode;
}

export interface RecordIdentity {
  title: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  summary?: React.ReactNode;
  details: RecordDetail[];
}

/**
 * The top of a record shown beside its list, in a `ListAndDetail`, or on a
 * full-width page: its name, badges, actions and a box of details. `back` is a
 * full page's link back, before the name: a `ListAndDetail` has its own. Beside a
 * page's own form or tabs, in a `ProfileSplit`, use a `RecordProfile`, which takes
 * the same `RecordIdentity` in a narrow column.
 */
function RecordHeader({
  title,
  badges,
  actions,
  summary,
  details,
  back,
}: RecordIdentity & { back?: React.ReactNode }) {
  const name = (
    <div className="flex flex-wrap items-center gap-2">
      <h2 className={cn("text-xl font-semibold", back && "leading-9")}>
        {title}
      </h2>
      {badges}
    </div>
  );
  return (
    <header className="flex flex-col gap-2">
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          {back ? (
            <div className="flex items-start gap-1">
              {back}
              {name}
            </div>
          ) : (
            name
          )}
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
