import type * as React from "react";

import { type Detail, DetailList } from "../components/detail-list";
import { cn } from "../lib/utils";

export interface RecordIdentity {
  title: React.ReactNode;
  badges?: React.ReactNode;
  actions?: React.ReactNode;
  summary?: React.ReactNode;
  details: Detail[];
}

/**
 * The top of a record shown beside its list, in a `ListAndDetail`, or on a
 * full-width page: its name, badges, actions and a `DetailList` in a box. On a full
 * page put a `BackLink` above it. `back` is only for a list-and-detail page that isn't
 * a `ListAndDetail` yet, whose arrow back sits before the name. Beside a page's own
 * form or tabs, in a `ProfileSplit`, use a `RecordProfile`, which takes the same
 * `RecordIdentity` in a narrow column.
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
        <div className="rounded-md bg-muted/40 p-3">
          <DetailList details={details} />
        </div>
      )}
    </header>
  );
}

export { RecordHeader };
