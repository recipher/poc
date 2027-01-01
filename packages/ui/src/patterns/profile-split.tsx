import type * as React from "react";

/**
 * A record's full page in two columns: who or what it is on the left, in a
 * `RecordProfile`, and its tabs or form on the right. On a phone they stack. It is
 * the page's `<main>`, and `label` names the left column. A record shown beside
 * its list goes in a `ListAndDetail` instead, with a `RecordHeader`.
 *
 * The left column takes focus when the button that had it goes, such as Archive.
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
        tabIndex={-1}
        aria-label={label}
        className="flex flex-col gap-4 pt-6 outline-none md:w-list-column md:shrink-0 md:border-r md:pr-6 md:pb-6"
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
