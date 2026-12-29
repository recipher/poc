import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import { AppHeader } from "@poc/chrome/components/app-header";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import { oneRecordOutlet } from "@poc/chrome/one-record";
import { EmptyState } from "@poc/ui/components/empty-state";
import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { WorkerStatusBadge } from "@poc/ui/components/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import type { ReactNode } from "react";
import {
  Link,
  NavLink,
  Outlet,
  redirect,
  useLocation,
  useRevalidator,
} from "react-router";

import { workerDataContext } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";
import { notPermittedReason } from "../lib/not-permitted";
import { isHrTeamMember } from "../lib/worker-actions.server";
import {
  type ListSearch,
  listSearchOfRequest,
  searchFor,
  useSearch,
} from "../lib/search";

import type { Route } from "./+types/workers";

/**
 * Lists the Workers FGA says the User may see (ADR 0035), failing closed
 * when FGA doesn't answer and nothing is cached.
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
    const [canCreate, hrTeamMember] = await Promise.all([
      mayCreate(context, "worker"),
      isHrTeamMember(context),
    ]);
    return { view: "none" as const, canCreate, hrTeamMember };
  }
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

function emptyMessage({ query, archived, misassigned, eor }: ListSearch) {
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

function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <div role="alert" className="flex items-center gap-4">
      <p className="text-sm text-muted-foreground">
        Worker couldn’t check which Workers you can see. Try again in a moment.
      </p>
      <Button
        size="sm"
        variant="outline"
        disabled={revalidator.state === "loading"}
        onClick={() => void revalidator.revalidate()}
      >
        Try again
      </Button>
    </div>
  );
}

export default function Workers({ loaderData }: Route.ComponentProps) {
  const byPayGroup =
    loaderData.view === "list" && (loaderData.misassigned || loaderData.eor);
  useNudges({
    kinds: byPayGroup
      ? ["worker", "account", "pay-group", "legal-entity"]
      : ["worker", "account"],
  });
  if (loaderData.view === "one") {
    return (
      <WorkerPage>
        <Outlet context={oneRecordOutlet} />
      </WorkerPage>
    );
  }
  if (loaderData.view === "none") {
    return (
      <NoWorkers
        canCreate={loaderData.canCreate}
        hrTeamMember={loaderData.hrTeamMember}
      />
    );
  }
  return <WorkersList {...loaderData} />;
}

function WorkerPage({
  canCreate = false,
  children,
}: {
  canCreate?: boolean;
  children: ReactNode;
}) {
  const { search } = useLocation();
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Worker"
        action={
          canCreate && (
            <Button size="sm" asChild>
              <Link to={{ pathname: "/workers/new", search }}>
                <PlusIcon aria-hidden className="size-4" />
                Add worker
              </Link>
            </Button>
          )
        }
      />
      {children}
    </div>
  );
}

/**
 * For a User who may neither add a Worker nor is an HR team member, only a
 * lagging member tuple lets them past the App gate, so render Not permitted
 * as the gate would.
 */
function NoWorkers({
  canCreate,
  hrTeamMember,
}: {
  canCreate: boolean;
  hrTeamMember: boolean;
}) {
  const { pathname } = useLocation();
  if (pathname === "/" && !canCreate && !hrTeamMember) {
    return <NotPermitted app="Worker" reason={notPermittedReason} />;
  }
  return (
    <WorkerPage canCreate={canCreate}>
      <main className="flex flex-1 flex-col p-6">
        {pathname === "/" ? (
          <EmptyState icon={UsersIcon}>
            {canCreate
              ? "No workers on your accounts yet. Add one to see them here."
              : "Your HR teams cover no workers yet."}
          </EmptyState>
        ) : (
          <Outlet />
        )}
      </main>
    </WorkerPage>
  );
}

const filterNames = { misassigned: "misassigned", eor: "EOR workers" };

function filterLabel(filter: keyof typeof filterNames, list: ListSearch) {
  if (!list[filter]) return `Show ${filterNames[filter]}`;
  const other = filter === "eor" ? "misassigned" : "eor";
  return list[other] ? `Show all ${filterNames[other]}` : "Show all";
}

const filterLink =
  "text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline";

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
  const list: ListSearch = { query, archived, misassigned, eor, page, size };
  const toggled = (filter: "archived" | keyof typeof filterNames) => ({
    pathname: "/",
    search: searchFor({ ...list, [filter]: !list[filter], page: 1 }),
  });

  return (
    <WorkerPage canCreate={canCreate}>
      <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
        <section
          aria-label="Workers"
          className={cn(
            "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
            selected && "hidden",
          )}
        >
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
                              (worker.account?.name ?? unknownCopy.account),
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
              {emptyMessage(list)}
            </p>
          )}
          <Pager
            page={page}
            pages={pages}
            href={(to) => pathname + searchFor({ ...list, page: to })}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to={toggled("archived")} className={filterLink}>
              {archived ? "Hide archived" : "Show archived"}
            </Link>
            {administrator && (
              <Link to={toggled("misassigned")} className={filterLink}>
                {filterLabel("misassigned", list)}
              </Link>
            )}
            <Link to={toggled("eor")} className={filterLink}>
              {filterLabel("eor", list)}
            </Link>
          </div>
        </section>
        <section
          aria-label="Selected worker"
          className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
        >
          <Outlet />
        </section>
      </main>
    </WorkerPage>
  );
}
