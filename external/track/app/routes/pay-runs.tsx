import { ClipboardDocumentCheckIcon } from "@heroicons/react/20/solid";
import { useNudges } from "@poc/nudge/react-router";
import { rangeOf } from "@poc/ui/components/pager";
import { ViewSwitch } from "@poc/ui/components/view-switch";
import { formatDate } from "@poc/ui/lib/date";
import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { PayRunStatusBadge } from "@poc/ui/patterns/pay-run-status-badge";
import { BackLink } from "@poc/ui/patterns/back-link";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { cleared, Filters, inUse } from "@poc/ui/patterns/filters";
import { ListAndDetail, type ListRow } from "@poc/ui/patterns/list-and-detail";
import { WhileLoading } from "@poc/ui/patterns/while-loading";
import { useRef } from "react";
import {
  Link,
  Outlet,
  type ShouldRevalidateFunctionArgs,
  useLocation,
  useParams,
} from "react-router";

import { NoPayRunsHeld } from "../components/nothing-held";
import { OverdueBadge } from "../components/overdue-badge";
import {
  listFilters,
  progressFilters,
  usePayRunFilters,
} from "../components/pay-run-filters";
import { PayRunsProgressView } from "../components/pay-runs-progress";
import { PayRunsViewSwitch } from "../components/pay-runs-view-switch";
import type { PayRunListing, PayRunView } from "../data/track.server";
import { askedPageOf, pageOfList, searchForPage } from "../lib/list-page";
import { payRunNoun } from "../lib/nouns";
import { filtersOf, filterValuesOf, isFiltered } from "../lib/pay-run-filters";
import type { PayRunsProgress } from "../lib/pay-run-progress";
import {
  askedOf,
  isPayRunOpen,
  isProgress,
  listViewOf,
  type ProgressFilters,
  progressFiltersOf,
  progressValuesOf,
  searchForList,
  searchForProgress,
} from "../lib/pay-run-views";
import { cycleKindLabels } from "../lib/pay-runs";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-runs";

const viewLabels = {
  active: "Active",
  historical: "Historical",
  all: "All",
} satisfies Record<PayRunView, string>;

export async function loader({ url, context }: Route.LoaderArgs) {
  const asked = askedOf(url);
  if (asked.layout === "progress") {
    const { filters, page } = asked;
    return {
      progress: await readTrack(context, (track) =>
        track.readPayRunsProgress({ page, ...filters }),
      ),
      filters,
    };
  }
  const { view, filters } = asked;
  const [found, filterOptions] = await readTrack(context, (track) =>
    Promise.all([
      track.listPayRuns({ view, ...filters }),
      track.listPayRunFilterOptions(),
    ]),
  );
  const { items: payRuns, ...paged } = pageOfList(found, asked.page);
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
    askedOf(currentUrl).layout !== askedOf(nextUrl).layout ||
    defaultShouldRevalidate
  );
}

export function meta() {
  return [{ title: "Pay runs" }];
}

export default function PayRuns({ loaderData }: Route.ComponentProps) {
  // Any Pay run's change may move Progress, the list and the page beside it.
  useNudges({ kinds: ["pay-run"] });
  if (!loaderData.progress) return <List {...loaderData} />;
  return loaderData.progress.held ? (
    <Progress progress={loaderData.progress} filters={loaderData.filters} />
  ) : (
    <NoneHeld />
  );
}

function NoneHeld() {
  return (
    <main className="flex flex-1 flex-col p-6">
      <NoPayRunsHeld />
    </main>
  );
}

/** Whether another list than the one on show is on its way, `asked` its query. */
function useIsLoading(asked: string) {
  const { pathname, search } = useLocation();
  const listed = (search: string) =>
    JSON.stringify(askedOf({ pathname, search }));
  return listed(asked) !== listed(search);
}

/** The title of the message in place of rows, for a screen reader. */
const messageIn = (drawn: HTMLElement) =>
  drawn.querySelector("[data-slot=message-title]")?.textContent ?? "";

function Progress({
  progress,
  filters,
}: {
  progress: PayRunsProgress;
  filters: ProgressFilters;
}) {
  const { search, change } = usePayRunFilters();
  // Ahead of the rows while they load, which `filters` says.
  const asked = progressFiltersOf(search);
  const loading = useIsLoading(search);
  const offered = progressFilters(progress, asked);
  const main = useRef<HTMLElement>(null);
  return (
    <main
      ref={main}
      tabIndex={-1}
      className="flex flex-1 flex-col gap-6 p-6 outline-none"
    >
      <div className="flex max-w-xl flex-col gap-3">
        <PayRunsViewSwitch
          shown={isProgress(search) ? "progress" : "list"}
          search={search}
        />
        <Filters
          noun={payRunNoun}
          search={{
            query: asked.search ?? "",
            onSearch: (typed) => change({ q: typed.trim() }),
            placeholder: "Pay group or Legal Entity",
          }}
          offered={offered}
          values={progressValuesOf(asked)}
          onChange={change}
        />
      </div>
      <WhileLoading
        loading={loading}
        label={payRunNoun.many}
        result={(drawn) =>
          progress.total > 0
            ? `${rangeOf(progress)} ${payRunNoun.many}`
            : messageIn(drawn)
        }
      >
        <PayRunsProgressView
          progress={progress}
          narrowed={
            isFiltered(filters)
              ? {
                  query: filters.search,
                  filters: inUse(
                    progressFilters(progress, filters),
                    progressValuesOf(filters),
                  ),
                  onClear: () => {
                    change({ q: "", ...cleared(offered) });
                    // The button goes with its message.
                    main.current?.focus();
                  },
                }
              : undefined
          }
          search={search}
          asked={loading ? askedPageOf(search, "progress-page") : progress.page}
        />
      </WhileLoading>
    </main>
  );
}

/** One of the List's rows: Progress and its own page say the rest. */
function rowOf(payRun: PayRunListing, search: string): ListRow {
  const { payDate, nextMilestone: next } = payRun;
  return {
    id: payRun.id,
    href: `/pay-runs/${payRun.id}${search}`,
    title: payRun.payGroup.name,
    details: [
      payRun.legalEntity?.name,
      `${cycleKindLabels[payRun.cycleKind]} · ${formatDate(payDate)}`,
      next &&
        `Next: ${next.name}, ${formatDate(next.plannedDate, {
          year: next.plannedDate.slice(0, 4) !== payDate.slice(0, 4),
        })}`,
    ].filter(Boolean),
    badges: (
      <>
        <PayRunStatusBadge status={payRun.status} />
        {payRun.overdue && <OverdueBadge />}
        {payRun.archived && <ArchivedBadge />}
      </>
    ),
  };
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
  const { pathname } = useLocation();
  const { payRunId } = useParams();
  const { search, change } = usePayRunFilters();
  // Ahead of the rows while they load, which `filters` says.
  const asked = filtersOf(search);
  const loading = useIsLoading(search);
  const offered = listFilters(filterOptions, asked, change);
  const selected = isPayRunOpen(pathname);
  const { held } = filterOptions;

  // A Pay run's address still gets its page, which says it's not found.
  if (!selected && !held) return <NoneHeld />;

  return (
    <ListAndDetail
      noun={payRunNoun}
      shows={selected ? "record" : "list"}
      selected={payRunId}
      backHref={`/pay-runs${isProgress(search) ? searchForProgress(search) : search}`}
      views={
        held && (
          <>
            {payGroupId && (
              <BackLink
                place={payRuns[0]?.payGroup.name ?? "the Pay group"}
                renderLink={(props) => (
                  <Link to={`/pay-groups/${payGroupId}`} {...props} />
                )}
              />
            )}
            <PayRunsViewSwitch
              shown={isProgress(search) && !selected ? "progress" : "list"}
              search={search}
            />
            <ViewSwitch
              label="Pay runs view"
              current={loading ? listViewOf(search) : view}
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
          </>
        )
      }
      // With none to see, filtered or not, it says nothing of others'.
      {...(held && {
        search: {
          query: asked.search ?? "",
          onSearch: (typed: string) => change({ q: typed.trim() }),
          placeholder: "Pay group or Legal Entity",
        },
        filters: {
          offered,
          values: filterValuesOf(asked),
          onChange: change,
        },
      })}
      rows={payRuns.map((payRun) => rowOf(payRun, search))}
      loading={loading}
      empty={
        !held ? (
          <NoPayRunsHeld />
        ) : isFiltered(filters) ? (
          <NoMatch
            noun={payRunNoun}
            query={filters.search}
            filters={inUse(
              listFilters(filterOptions, filters, change),
              filterValuesOf(filters),
            )}
            onClear={() => change({ q: "", ...cleared(offered) })}
          />
        ) : (
          <NothingYet
            icon={ClipboardDocumentCheckIcon}
            {...(view === "active"
              ? { noun: payRunNoun, waiting: "to track now" }
              : {
                  noun:
                    view === "historical"
                      ? { ...payRunNoun, many: "historical Pay runs" }
                      : payRunNoun,
                })}
          />
        )
      }
      paging={{
        page,
        // Only while it loads: an address past the last page shows the last.
        asked: loading ? askedPageOf(search) : page,
        pages,
        size,
        total,
        href: (to) => pathname + searchForPage(search, to),
      }}
      renderLink={({ href, ...props }, { keepScroll }) => (
        <Link to={href} preventScrollReset={keepScroll} {...props} />
      )}
    >
      {(selected || payRuns.length > 0) && <Outlet />}
    </ListAndDetail>
  );
}
