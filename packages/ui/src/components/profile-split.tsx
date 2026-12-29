import type * as React from "react";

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
