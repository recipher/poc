import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { workerDataContext } from "../data/workers.server";
import { listSearchOfRequest, searchFor, useSearch } from "../lib/search";

import type { Route } from "./+types/workers";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, archived, page, size } = listSearchOfRequest(request);
  return {
    query,
    archived,
    size,
    ...(await context
      .get(workerDataContext)
      .searchWorkers(query, { archived, page, size })),
  };
}

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const workers = archived ? "archived workers" : "workers";
  return query.trim() ? (
    <>
      No {workers} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${workers}.`
  );
}

export function meta() {
  return [{ title: "Workers" }];
}

/**
 * The list of workers beside the one selected or the form open, if any.
 * Narrow, it shows only one of them: the list at `/`, the rest at
 * `/workers/…`.
 */
export default function Workers({ loaderData }: Route.ComponentProps) {
  const { query, archived, size, workers, page, pages } = loaderData;
  const { pathname, search } = useLocation();
  const selected = pathname !== "/";
  const onSearch = useSearch();
  // Added, changed, Archived and restored Workers show without a reload, and
  // so do changes to the Accounts they work for, once Worker's Copy has them.
  useNudges({ kinds: ["worker", "account"] });

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="workers-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="workers-heading" className="text-2xl font-semibold">
            Workers
          </h1>
          <Button size="sm" asChild>
            <Link to={{ pathname: "/workers/new", search }}>
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Link>
          </Button>
        </header>
        <SearchInput
          label="Search workers"
          placeholder="Name or role"
          value={query}
          onSearch={onSearch}
        />
        {workers.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {workers.map((worker) => (
              <li key={worker.id}>
                <NavLink
                  to={{ pathname: `/workers/${worker.id}`, search }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Flag
                      country={worker.country}
                      className="h-4 w-auto shrink-0"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{worker.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {[
                          worker.role,
                          worker.accountId &&
                            (worker.account?.name ?? "Unknown account"),
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </span>
                    </span>
                  </span>
                  <WorkerStatusBadge status={worker.status} />
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {emptyMessage(query, archived)}
          </p>
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname + searchFor({ query, archived, page: to, size })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/",
            search: searchFor({ query, archived: !archived, page: 1, size }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected worker"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
