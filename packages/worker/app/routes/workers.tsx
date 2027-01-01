import { PlusIcon } from "@heroicons/react/16/solid";
import { UsersIcon } from "@heroicons/react/20/solid";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { Button } from "@poc/ui/components/button";
import { AppHeader } from "@poc/chrome/components/app-header";
import { NotPermitted } from "@poc/chrome/components/not-permitted";
import {
  oneRecordOutlet,
  useAddressFilters,
  useAddressSearch,
} from "@poc/ui/react-router";
import { CouldntLoad, NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import {
  cleared,
  type Filter,
  inUse,
  showArchived,
} from "@poc/ui/patterns/filters";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { WorkerStatusBadge } from "@poc/ui/patterns/worker-status-badge";
import { useNudges } from "@poc/nudge/react-router";
import type { ComponentProps, ReactNode } from "react";
import {
  Link,
  Outlet,
  redirect,
  useLocation,
  useParams,
  useRevalidator,
} from "react-router";

import { BackToWorkers } from "../components/back-to-workers";
import { workerDataContext } from "../data/workers.server";
import { unknownCopy } from "../lib/copies";
import { notPermittedReason } from "../lib/not-permitted";
import { workerNoun } from "../lib/noun";
import { isHrTeamMember } from "../lib/worker-actions.server";
import {
  type ListSearch,
  listSearchOf,
  listSearchOfRequest,
  narrowed,
  searchFor,
  useListSearch,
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
  const search = useAddressSearch();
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
  const permitted = canCreate || hrTeamMember;
  if (pathname === "/" && !permitted) {
    return <NotPermitted app="Worker" reason={notPermittedReason} />;
  }
  return (
    <WorkerPage canCreate={canCreate}>
      <main className="flex flex-1 flex-col gap-4 p-6">
        {pathname === "/" ? (
          <NothingYet
            icon={UsersIcon}
            noun={workerNoun}
            {...(canCreate
              ? { renderAdd: (props) => <AddWorkerLink {...props} /> }
              : { line: "Workers appear here once your HR teams cover them." })}
          />
        ) : (
          <>
            {permitted && <BackToWorkers />}
            <Outlet />
          </>
        )}
      </main>
    </WorkerPage>
  );
}

const misassignedFilter: Filter = {
  kind: "switch",
  name: "misassigned",
  label: "Misassigned",
};
const eorFilter: Filter = { kind: "switch", name: "eor", label: "EOR workers" };

/** What the loader narrows the list by, which is each filter's parameter too. */
const filterValues = ({ archived, misassigned, eor }: ListSearch) => ({
  archived,
  misassigned,
  eor,
});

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
  const current = useListSearch();
  const { id } = useParams();
  const shows =
    pathname === "/"
      ? "list"
      : /\/(new|edit)\/?$/.test(pathname)
        ? "form"
        : "record";
  const address = useAddressFilters();
  // Ahead of the rows while they load, which `list` says.
  const asked = listSearchOf(address.search);
  const search = searchFor(asked);
  const loading = search !== current;
  const list: ListSearch = { query, archived, misassigned, eor, page, size };
  const offered = [
    ...(administrator ? [misassignedFilter] : []),
    eorFilter,
    showArchived,
  ];
  // Nothing to choose while there are none, or the list couldn't load.
  const choosable = !unavailable && (workers.length > 0 || narrowed(list));

  return (
    <WorkerPage canCreate={canCreate}>
      <ListAndDetail
        noun={workerNoun}
        shows={shows}
        selected={id}
        backHref={`/${search}`}
        search={{
          query: asked.query,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Name or role",
        }}
        filters={{
          offered,
          values: filterValues(asked),
          onChange: address.change,
        }}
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
        loading={loading}
        empty={
          unavailable ? (
            <Unavailable />
          ) : narrowed(list) ? (
            <NoMatch
              noun={workerNoun}
              query={query}
              filters={inUse(offered, filterValues(list))}
              onClear={() => address.change({ q: "", ...cleared(offered) })}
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
          // Only while it loads: an address past the last page shows the last.
          asked: loading ? asked.page : page,
          pages,
          size,
          total,
          href: (to) =>
            pathname + searchFor({ ...(loading ? asked : list), page: to }),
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
