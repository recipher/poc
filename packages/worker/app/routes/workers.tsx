import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import { AppHeader } from "@poc/chrome/components/app-header";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import { oneRecordOutlet } from "@poc/ui/react-router";
import { CouldntLoad, NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import type { ComponentProps, ReactNode } from "react";
import {
  Link,
  Outlet,
  redirect,
  useLocation,
  useNavigate,
  useParams,
  useRevalidator,
} from "react-router";

import { workerDataContext } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";
import { notPermittedReason } from "../lib/not-permitted";
import { workerNoun } from "../lib/noun";
import { isHrTeamMember } from "../lib/worker-actions.server";
import {
  clearedSearch,
  type ListSearch,
  listSearchOfRequest,
  narrowed,
  searchFor,
  useListSearch,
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
      total: 0,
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

export function meta() {
  return [{ title: "Workers" }];
}

function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <CouldntLoad
      noun={workerNoun}
      retrying={revalidator.state === "loading"}
      onRetry={() => void revalidator.revalidate()}
    />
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

function AddWorkerLink(props: Omit<ComponentProps<typeof Link>, "to">) {
  const { search } = useLocation();
  return <Link {...props} to={{ pathname: "/workers/new", search }} />;
}

function WorkerPage({
  canCreate = false,
  children,
}: {
  canCreate?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Worker"
        action={
          canCreate && (
            <Button size="sm" asChild>
              <AddWorkerLink>
                <PlusIcon aria-hidden className="size-4" />
                Add Worker
              </AddWorkerLink>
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
          <NothingYet
            icon={UsersIcon}
            noun={workerNoun}
            {...(canCreate
              ? { renderAdd: (props) => <AddWorkerLink {...props} /> }
              : { line: "Workers appear here once your HR teams cover them." })}
          />
        ) : (
          <Outlet />
        )}
      </main>
    </WorkerPage>
  );
}

const filterNames = { misassigned: "Misassigned", eor: "EOR workers" };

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
  total,
}: Extract<Route.ComponentProps["loaderData"], { view: "list" }>) {
  const { pathname } = useLocation();
  const search = useListSearch();
  const { id } = useParams();
  const shows =
    pathname === "/"
      ? "list"
      : /\/(new|edit)\/?$/.test(pathname)
        ? "form"
        : "record";
  const onSearch = useSearch();
  const navigate = useNavigate();
  const list: ListSearch = { query, archived, misassigned, eor, page, size };
  const filtersInUse = (["misassigned", "eor"] as const).filter(
    (filter) => list[filter],
  );
  // Nothing to choose while there are none, or the list couldn't load.
  const choosable = !unavailable && (workers.length > 0 || narrowed(list));
  const toggled = (filter: "archived" | keyof typeof filterNames) => ({
    pathname: "/",
    search: searchFor({ ...list, [filter]: !list[filter], page: 1 }),
  });

  return (
    <WorkerPage canCreate={canCreate}>
      <ListAndDetail
        noun={workerNoun}
        shows={shows}
        selected={id}
        backHref={`/${search}`}
        search={{ query, onSearch, placeholder: "Name or role" }}
        filters={
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            <Link to={toggled("archived")} className={filterLink}>
              {archived ? "Hide Archived" : "Show Archived"}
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
        }
        rows={workers.map((worker) => ({
          id: worker.id,
          href: `/workers/${worker.id}${search}`,
          title: worker.name,
          country: worker.country,
          details: [
            [
              worker.role,
              worker.accountId && (worker.account?.name ?? unknownCopy.account),
            ]
              .filter(Boolean)
              .join(" · "),
          ],
          badges: <WorkerStatusBadge status={worker.status} />,
        }))}
        empty={
          unavailable ? (
            <Unavailable />
          ) : narrowed(list) ? (
            <NoMatch
              noun={workerNoun}
              query={query}
              filters={filtersInUse.map((filter) => filterNames[filter])}
              archived={archived}
              onClear={() =>
                void navigate(
                  { pathname, search: clearedSearch(list) },
                  { replace: true, preventScrollReset: true },
                )
              }
            />
          ) : (
            <NothingYet
              icon={UsersIcon}
              noun={workerNoun}
              renderAdd={
                canCreate ? (props) => <AddWorkerLink {...props} /> : undefined
              }
            />
          )
        }
        paging={{
          page,
          pages,
          size,
          total,
          href: (to) => pathname + searchFor({ ...list, page: to }),
        }}
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link to={href} preventScrollReset={keepScroll} {...props} />
        )}
      >
        {(shows !== "list" || choosable) && <Outlet />}
      </ListAndDetail>
    </WorkerPage>
  );
}
