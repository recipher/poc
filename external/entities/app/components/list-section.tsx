import { Pager } from "@poc/ui/components/pager";
import { cn } from "@poc/ui/lib/utils";
import type { ReactNode } from "react";
import { Link, Outlet, useLocation } from "react-router";

export function ListSection<
  S extends { query: string; archived: boolean; page: number },
>({
  label,
  selectedLabel,
  things,
  path,
  list,
  pages,
  searchFor,
  filters,
  empty,
  children,
}: {
  label: string;
  selectedLabel: string;
  things: string;
  path: string;
  list: S;
  pages: number;
  searchFor: (list: S) => string;
  filters: ReactNode;
  empty: boolean;
  children: ReactNode;
}) {
  const { pathname } = useLocation();
  const selected = pathname.replace(/\/$/, "") !== path;
  const { query, archived, page } = list;

  return (
    // The column starts at the line, its divider running from it down.
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        aria-label={label}
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        {filters}
        {empty ? (
          <p className="text-sm text-muted-foreground">
            {emptyMessage(archived ? `archived ${things}` : things, query)}
          </p>
        ) : (
          children
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) => pathname + searchFor({ ...list, page: to })}
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: path,
            search: searchFor({ ...list, archived: !archived, page: 1 }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide Archived" : "Show Archived"}
        </Link>
      </section>
      <section
        aria-label={selectedLabel}
        className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}

function emptyMessage(things: string, query: string) {
  return query.trim() ? (
    <>
      No {things} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${things}.`
  );
}
