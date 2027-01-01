import * as React from "react";

export interface Detail {
  label: string;
  value: React.ReactNode;
}

/**
 * One record's labels and values: labels on the left, or above their values where
 * the space it's given is narrow, such as on a phone or in a side column. For a
 * record's own page use a `RecordHeader` or `RecordProfile`, which draw one, and for
 * many records a `Table`. Leave out a detail that doesn't apply, and write "None yet"
 * for one that's empty.
 *
 * It takes the width it's given, not its contents', so in a row give it some.
 */
function DetailList({ details }: { details: readonly Detail[] }) {
  return (
    <div className="@container w-full">
      <dl className="flex flex-col gap-2 text-sm @sm:grid @sm:grid-cols-[max-content_minmax(0,1fr)] @sm:gap-x-6">
        {details.map(({ label, value }) => (
          <div key={label} className="flex flex-col @sm:contents">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="min-w-0 wrap-break-word">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

export { DetailList };
