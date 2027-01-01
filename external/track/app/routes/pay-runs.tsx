import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import {
  Link,
  NavLink,
  Outlet,
  type ShouldRevalidateFunctionArgs,
  useLocation,
} from "react-router";

import { ListPager } from "../components/list-pager";
import { NoPayRuns } from "../components/no-pay-runs";
import {
  PayRunFilterBar,
  ProgressFilterBar,
} from "../components/pay-run-filters";
import { PartiesLine } from "../components/parties";
import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import { PayRunsProgressView } from "../components/pay-runs-progress";
import { PayRunsViewSwitch } from "../components/pay-runs-view-switch";
import type { PayRunView } from "../data/track.server";
import { askedPageOf, pageOfList } from "../lib/list-page";
import { readTrack } from "../lib/track-data.server";
import { filtersOf, isFiltered } from "../lib/pay-run-filters";
import type { PayRunsProgress } from "../lib/pay-run-progress";
import {
  isProgress,
  listViewOf,
  type ProgressFilters,
  progressFiltersOf,
  searchForList,
  searchWithinList,
} from "../lib/pay-run-views";
import { cycleKindLabels } from "../lib/pay-runs";

import type { Route } from "./+types/pay-runs";

const viewLabels = {
  active: "Active",
  historical: "Historical",
  all: "All",
} satisfies Record<PayRunView, string>;

// A selected Pay run shows beside the List, whichever view it was opened from.
const isSelected = (pathname: string) =>
  pathname.replace(/\/$/, "") !== "/pay-runs";

const showsProgress = ({
  pathname,
  search,
}: Pick<URL, "pathname" | "search">) =>
  isProgress(search) && !isSelected(pathname);

export async function loader({ url, context }: Route.LoaderArgs) {
  if (showsProgress(url)) {
    const filters = progressFiltersOf(url.search);
    const page = askedPageOf(url.search, "progress-page");
    return {
      progress: await readTrack(context, (track) =>
        track.readPayRunsProgress({ page, ...filters }),
      ),
      filters,
    };
  }
  const view = listViewOf(url.search);
  const filters = filtersOf(url.search);
  const [found, filterOptions] = await readTrack(context, (track) =>
    Promise.all([
      track.listPayRuns({ view, ...filters }),
      track.listPayRunFilterOptions(),
    ]),
  );
  const { items: payRuns, ...paged } = pageOfList(
    found,
    askedPageOf(url.search),
  );
  return { progress: null, view, filters, filterOptions, payRuns, ...paged };
}

/**
 * Opening a Pay run from Progress, and coming back, changes what the loader
 * reads though neither its own path nor the query changes.
 */
export function shouldRevalidate({
  currentUrl,
  nextUrl,
  defaultShouldRevalidate,
}: ShouldRevalidateFunctionArgs) {
  return (
    showsProgress(currentUrl) !== showsProgress(nextUrl) ||
    defaultShouldRevalidate
  );
}

export function meta() {
  return [{ title: "Pay runs" }];
}

export default function PayRuns({ loaderData }: Route.ComponentProps) {
  // Any Pay run's change may move Progress, the list and the page beside it.
  useNudges({ kinds: ["pay-run"] });
  return loaderData.progress ? (
    <Progress progress={loaderData.progress} filters={loaderData.filters} />
  ) : (
    <List {...loaderData} />
  );
}

function Progress({
  progress,
  filters,
}: {
  progress: PayRunsProgress;
  filters: ProgressFilters;
}) {
  return (
    <main className="flex flex-1 flex-col gap-6 px-6 py-6">
      {progress.held ? (
        <>
          <PayRunsViewSwitch shown="progress" />
          <ProgressFilterBar
            filters={filters}
            accounts={progress.accounts}
            operationsTeams={progress.operationsTeams}
            accountPartyCount={progress.accountPartyCount}
          />
          <PayRunsProgressView
            progress={progress}
            filtered={isFiltered(filters)}
          />
        </>
      ) : (
        <NoPayRuns />
      )}
    </main>
  );
}

function List({
  payRuns,
  total,
  page,
  pages,
  size,
  view,
  filters,
  filterOptions,
}: Extract<Route.ComponentProps["loaderData"], { progress: null }>) {
  const { payGroupId } = filters;
  const { pathname, search } = useLocation();
  const selected = isSelected(pathname);
  const filtered = isFiltered(filters);

  // A Pay run's address still gets its page, which says it's not found.
  // With none at all to see, filtered or not, it says nothing of others'.
  if (!selected && !filterOptions.held) {
    return (
      <main className="flex flex-1 flex-col px-6">
        <NoPayRuns />
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        aria-label="Pay runs"
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        {payGroupId && (
          <Link
            to={`/pay-groups/${payGroupId}`}
            className="text-sm text-muted-foreground underline"
          >
            Back to {payRuns[0]?.payGroup.name ?? "the Pay group"}
          </Link>
        )}
        <PayRunsViewSwitch shown="list" />
        <ViewSwitch
          label="Pay runs view"
          current={view}
          views={(payGroupId
            ? (["active", "historical", "all"] as const)
            : (["active", "historical"] as const)
          ).map((each) => ({
            value: each,
            label: viewLabels[each],
            href: pathname + searchForList(search, each),
          }))}
          renderLink={({ href, ...link }) => <Link to={href} {...link} />}
        />
        <PayRunFilterBar filters={filters} options={filterOptions} />
        {total === 0 &&
          (filtered ? (
            <p className="text-sm text-muted-foreground">
              No Pay runs match.{" "}
              <Link
                to={{
                  pathname,
                  search: searchWithinList(search, { payGroupId }),
                }}
                className="text-foreground underline underline-offset-4"
              >
                Clear filters
              </Link>
            </p>
          ) : view !== "historical" ? (
            <NoPayRuns />
          ) : (
            <p className="text-sm text-muted-foreground">
              No historical Pay runs yet.
            </p>
          ))}
        <ul
          aria-label="Pay runs"
          className={cn("flex flex-col gap-1", total === 0 && "hidden")}
        >
          {payRuns.map((payRun) => (
            <li key={payRun.id}>
              <NavLink
                to={{ pathname: `/pay-runs/${payRun.id}`, search }}
                className={({ isActive }) =>
                  cn(
                    "flex flex-col rounded-md px-3 py-2 hover:bg-muted",
                    isActive && "bg-muted",
                  )
                }
              >
                <span data-field className="truncate font-medium">
                  {payRun.payGroup.name}
                  {payRun.legalEntity && ` · ${payRun.legalEntity.name}`}
                </span>
                <span className="flex gap-3 text-sm text-muted-foreground">
                  <span data-field>{cycleKindLabels[payRun.cycleKind]}</span>
                  <span data-field>{formatDate(payRun.payDate)}</span>
                </span>
                <span className="flex flex-wrap items-center gap-2">
                  <PayRunStatusBadge data-field status={payRun.status} />
                  {payRun.overdue && <OverdueBadge data-field />}
                  {payRun.archived && <ArchivedBadge data-field />}
                </span>
                {payRun.nextMilestone && (
                  <>
                    <span data-field className="text-sm text-muted-foreground">
                      Next: {payRun.nextMilestone.name},{" "}
                      {formatDate(payRun.nextMilestone.plannedDate)}
                    </span>
                    <PartiesLine
                      data-field
                      className="text-sm text-muted-foreground"
                      parties={payRun.nextMilestone.parties}
                    />
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        {total > 0 && (
          <ListPager page={page} pages={pages} size={size} total={total} />
        )}
      </section>
      <section
        aria-label="Selected Pay run"
        className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
