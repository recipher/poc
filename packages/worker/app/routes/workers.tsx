import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import { oneRecordOutlet } from "@poc/chrome/one-record";
import { EmptyState } from "@poc/ui/components/empty-state";
import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import {
  Link,
  NavLink,
  Outlet,
  redirect,
  useLocation,
  useRevalidator,
} from "react-router";

import { workerDataContext } from "../data/workers.server";
import { notPermittedReason } from "../lib/not-permitted";
import { listSearchOfRequest, searchFor, useSearch } from "../lib/search";

import type { Route } from "./+types/workers";

/**
 * The Workers FGA says the User may see (ADR 0035): an Administrator's list
 * is unfiltered, and anyone else's shows only their ids, searched, filtered,
 * counted and paged as before. With exactly one, Archived included, the list
 * goes straight to it, and its page and edit form show it in the profile
 * split, with no list (`@poc/chrome`'s `useOneRecord`). With none, as for an Account Owner
 * whose Accounts have no Workers, it's an empty state, offering Add with
 * `can_create` on `app:worker`, or Not permitted without it. The list, too,
 * offers Add only with `can_create`. When FGA doesn't answer and nothing is
 * cached, it lists nothing and offers a retry: it fails closed. Only an
 * Administrator, whose list is unfiltered, may list only the Misassigned
 * Workers: anyone else's `misassigned` is ignored. Anyone may list only the
 * EOR workers among those they see (`eor`).
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const search = listSearchOfRequest(request);
  const { query, archived, page, size } = search;
  const workers = context.get(workerDataContext);
  let visible;
  try {
    visible = await workers.viewableWorkers(context.get(fgaContext));
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return {
      view: "list" as const,
      query,
      archived,
      misassigned: false,
      eor: search.eor,
      administrator: false,
      size,
      unavailable: true,
      canCreate: false,
      workers: [],
      page: 1,
      pages: 1,
    };
  }
  if (visible !== "all" && visible.length === 0) {
    return {
      view: "none" as const,
      canCreate: await mayCreate(context, "worker"),
    };
  }
  // Decided from the ids alone. From the list itself it goes to the one
  // Worker; on its page or edit form, there's no list beside it.
  const [only, ...others] = visible === "all" ? [] : visible;
  if (only !== undefined && others.length === 0) {
    if (new URL(request.url).pathname === "/") {
      throw redirect(`/workers/${only}`);
    }
    return { view: "one" as const };
  }
  const administrator = visible === "all";
  const misassigned = administrator && search.misassigned;
  const { eor } = search;
  return {
    view: "list" as const,
    query,
    archived,
    misassigned,
    eor,
    administrator,
    size,
    unavailable: false,
    canCreate: await mayCreate(context, "worker"),
    ...(await workers.searchWorkers(query, {
      visible,
      archived,
      misassigned,
      eor,
      page,
      size,
    })),
  };
}

/** What the list says when it lists nothing. */
function emptyMessage(
  query: string,
  archived: boolean,
  misassigned: boolean,
  eor: boolean,
) {
  const workers = [
    archived && "archived",
    misassigned && "misassigned",
    eor ? "EOR workers" : "workers",
  ]
    .filter(Boolean)
    .join(" ");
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
        Worker couldn’t check which Workers you can see. Try again in a moment.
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
 * The list of workers beside the one selected or the form open, if any.
 * Narrow, it shows only one of them: the list at `/`, the rest at
 * `/workers/…`. With one Worker, only it, in the profile split; with none,
 * an empty state.
 */
export default function Workers({ loaderData }: Route.ComponentProps) {
  // Added, changed, Archived and restored Workers show without a reload, and
  // so do changes to the Accounts they work for, once Worker's Copy has them,
  // and, listing the Misassigned or the EOR workers, to Pay groups and
  // Legal Entities.
  const byPayGroup =
    loaderData.view === "list" && (loaderData.misassigned || loaderData.eor);
  useNudges({
    kinds: byPayGroup
      ? ["worker", "account", "pay-group", "legal-entity"]
      : ["worker", "account"],
  });
  if (loaderData.view === "one") {
    return <Outlet context={oneRecordOutlet} />;
  }
  if (loaderData.view === "none") {
    return <NoWorkers canCreate={loaderData.canCreate} />;
  }
  return <WorkersList {...loaderData} />;
}

/**
 * The App when the User sees no Worker, as an Account Owner whose Accounts
 * have none: an empty state with Add at `/`, and the form it opens. One who
 * may not add Workers either, which only a lagging member tuple lets past
 * the App gate, is Not permitted, as the gate would say.
 */
function NoWorkers({ canCreate }: { canCreate: boolean }) {
  const { pathname, search } = useLocation();
  if (pathname !== "/") {
    return (
      <main className="flex min-h-svh flex-col p-6">
        <Outlet />
      </main>
    );
  }
  if (!canCreate) {
    return <NotPermitted app="Worker" reason={notPermittedReason} />;
  }
  return (
    <main className="flex min-h-svh flex-col gap-4 p-6">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold">Workers</h1>
        <Button size="sm" asChild>
          <Link to={{ pathname: "/workers/new", search }}>
            <PlusIcon aria-hidden className="size-4" />
            Add
          </Link>
        </Button>
      </header>
      <EmptyState icon={UsersIcon}>
        No workers on your accounts yet. Add one to see them here.
      </EmptyState>
    </main>
  );
}

/** How a link under the list that filters it looks. */
const filterLink =
  "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

/** The list, beside the Worker selected or the form open, if any. */
function WorkersList({
  query,
  archived,
  misassigned,
  eor,
  administrator,
  size,
  unavailable,
  canCreate,
  workers,
  page,
  pages,
}: Extract<Route.ComponentProps["loaderData"], { view: "list" }>) {
  const { pathname, search } = useLocation();
  const selected = pathname !== "/";
  const onSearch = useSearch();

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
          {canCreate && (
            <Button size="sm" asChild>
              <Link to={{ pathname: "/workers/new", search }}>
                <PlusIcon aria-hidden className="size-4" />
                Add
              </Link>
            </Button>
          )}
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
          <p className="text-sm text-muted-foreground">
            {emptyMessage(query, archived, misassigned, eor)}
          </p>
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname +
            searchFor({ query, archived, misassigned, eor, page: to, size })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Link
            to={{
              pathname: "/",
              search: searchFor({
                query,
                archived: !archived,
                misassigned,
                eor,
                page: 1,
                size,
              }),
            }}
            className={filterLink}
          >
            {archived ? "Hide archived" : "Show archived"}
          </Link>
          {administrator && (
            <Link
              to={{
                pathname: "/",
                search: searchFor({
                  query,
                  archived,
                  misassigned: !misassigned,
                  eor,
                  page: 1,
                  size,
                }),
              }}
              className={filterLink}
            >
              {misassigned
                ? eor
                  ? "Show all EOR workers"
                  : "Show all"
                : "Show misassigned"}
            </Link>
          )}
          <Link
            to={{
              pathname: "/",
              search: searchFor({
                query,
                archived,
                misassigned,
                eor: !eor,
                page: 1,
                size,
              }),
            }}
            className={filterLink}
          >
            {eor
              ? misassigned
                ? "Show all misassigned"
                : "Show all"
              : "Show EOR workers"}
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
