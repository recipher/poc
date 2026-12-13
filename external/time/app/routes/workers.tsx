import { UsersIcon } from "@heroicons/react/20/solid";
import { oneRecordOutlet } from "@poc/chrome/one-record";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext } from "@poc/fga/react-router.server";
import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { EmptyState } from "@poc/ui/components/empty-state";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { cn } from "@poc/ui/lib/utils";
import {
  Link,
  NavLink,
  Outlet,
  redirect,
  useLocation,
  useRevalidator,
} from "react-router";

import { timeDataContext } from "../data/workers.server";
import {
  type ListSearch,
  listSearchOfRequest,
  searchFor,
  useSearch,
} from "../lib/search";

import type { Route } from "./+types/workers";

/**
 * The Workers FGA says the User may view (ADR 0035), from Time's Copy: an
 * Administrator's list is unfiltered, and anyone else's shows only their
 * ids, searched, counted and paged. One or none is counted from the ids the
 * Copy holds, Archived included, so a Worker FGA knows before the Copy does
 * never counts: with exactly one, the list goes straight to them, and their
 * page shows them in the profile split, with no list (`@poc/chrome`'s
 * `useOneRecord`); with none, it's an empty state. When FGA doesn't answer
 * and nothing is cached, it lists nothing and offers a retry: it fails
 * closed. Nothing here writes.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, archived, page, size } = listSearchOfRequest(request);
  const timeData = context.get(timeDataContext);
  let visible;
  try {
    visible = await timeData.viewableWorkers(context.get(fgaContext));
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return {
      view: "list" as const,
      query,
      archived,
      size,
      unavailable: true,
      workers: [],
      page: 1,
      pages: 1,
    };
  }
  if (visible !== "all") {
    const held = await timeData.heldWorkerIds(visible);
    if (held.length === 0) return { view: "none" as const };
    // From the list itself it goes to the one Worker; on their page,
    // there's no list beside it.
    const [only] = held;
    if (held.length === 1) {
      if (new URL(request.url).pathname === "/workers") {
        throw redirect(`/workers/${only}`);
      }
      return { view: "one" as const };
    }
  }
  return {
    view: "list" as const,
    query,
    archived,
    size,
    unavailable: false,
    ...(await timeData.searchWorkers(query, { visible, archived, page, size })),
  };
}

/** What the list says when it lists nothing. */
function emptyMessage({ query, archived }: ListSearch) {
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

/** In place of the list while FGA doesn’t answer: no rows, and a retry. */
function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <Alert>
      <AlertDescription>
        Time couldn’t check which Workers you can see. Try again in a moment.
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          disabled={revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}

/**
 * The list of workers beside the one selected, if any. Narrow, it shows
 * only one of them: the list at `/workers`, a Worker at `/workers/…`. With one
 * Worker, only them, in the profile split; with none, an empty state.
 */
export default function Workers({ loaderData }: Route.ComponentProps) {
  if (loaderData.view === "one") {
    return <Outlet context={oneRecordOutlet} />;
  }
  if (loaderData.view === "none") return <NoWorkers />;
  return <WorkersList {...loaderData} />;
}

/**
 * The App when the User may view no Worker Time holds, as an Account Owner
 * whose Accounts have none: an empty state at `/workers`. Elsewhere, the page,
 * which is then Not found.
 */
function NoWorkers() {
  const { pathname } = useLocation();
  if (pathname !== "/workers") {
    return (
      <main className="flex min-h-svh flex-col p-6">
        <Outlet />
      </main>
    );
  }
  return (
    <main className="flex min-h-svh flex-col gap-4 p-6">
      <h1 className="text-2xl font-semibold">Workers</h1>
      <EmptyState icon={UsersIcon}>No workers on your accounts yet.</EmptyState>
    </main>
  );
}

/** How a link under the list that filters it looks. */
const filterLink =
  "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/** The list, beside the Worker selected, if any. */
function WorkersList({
  query,
  archived,
  size,
  unavailable,
  workers,
  page,
  pages,
}: Extract<Route.ComponentProps["loaderData"], { view: "list" }>) {
  const { pathname, search } = useLocation();
  const selected = pathname !== "/workers";
  const onSearch = useSearch();
  const list: ListSearch = { query, archived, page, size };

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
        </header>
        <SearchInput
          label="Search workers"
          placeholder="Name or role"
          value={query}
          onSearch={onSearch}
        />
        {unavailable ? (
          <Unavailable />
        ) : workers.length > 0 ? (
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
          <p className="text-sm text-muted-foreground">{emptyMessage(list)}</p>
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
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Link
            to={{
              pathname: "/workers",
              search: searchFor({ ...list, archived: !archived, page: 1 }),
            }}
            className={filterLink}
          >
            {archived ? "Hide archived" : "Show archived"}
          </Link>
        </div>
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
