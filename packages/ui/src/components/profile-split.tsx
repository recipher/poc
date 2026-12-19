import type * as React from "react";

/**
 * An App's page when the User sees exactly one record: the two panes a list
 * and its selection take, with the record's `profile` (a `RecordProfile`) in
 * an `aside` labelled `label` where the list would be, and `children` (the
 * record's tabs and the current tab, or its edit form) on the right. There's
 * no list, search, Add or way back. Narrow, the panes stack. It goes below
 * the App header (`@poc/chrome`'s `AppHeader`), in a column filling the
 * frame's height, and its divider runs from the App header's line down.
 */
function ProfileSplit({
  label,
  profile,
  children,
}: {
  label: string;
  profile: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <aside
        aria-label={label}
        className="flex flex-col gap-4 pt-6 md:w-list-column md:shrink-0 md:border-r md:pr-6 md:pb-6"
      >
        {profile}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-4 pb-6 md:pt-6">
        {children}
      </section>
    </main>
  );
}

export { ProfileSplit };
