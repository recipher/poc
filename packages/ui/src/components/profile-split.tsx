import type * as React from "react";

/**
 * An App's page when the User sees exactly one record: the two panes a list
 * and its selection take, with the record's `profile` (a `RecordProfile`) in
 * an `aside` labelled `label` where the list would be, and `children` (the
 * record's tabs and the current tab, or its edit form) on the right. There's
 * no list, search, Add or way back. Narrow, the panes stack.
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
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <aside
        aria-label={label}
        className="flex flex-col gap-4 md:w-80 md:shrink-0 md:border-r md:pr-6"
      >
        {profile}
      </aside>
      <section className="flex min-w-0 flex-1 flex-col gap-4">
        {children}
      </section>
    </main>
  );
}

export { ProfileSplit };
