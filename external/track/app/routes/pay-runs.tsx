import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Pager } from "@poc/ui/components/pager";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { NoPayRuns } from "../components/no-pay-runs";
import { PayRunFilterBar } from "../components/pay-run-filters";
import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import type { PayRunView } from "../data/track.server";
import { askedPageOf, pageOfList, searchForPage } from "../lib/list-page";
import { readTrack } from "../lib/track-data.server";
import { filtersOf, isFiltered, searchWith } from "../lib/pay-run-filters";
import { cycleKindLabels } from "../lib/pay-runs";

import type { Route } from "./+types/pay-runs";

/**
 * The list's view its search asks for: `?view=historical`, `?view=all`
 * (as a Pay group's page opens it), or Active.
 */
function viewOf(search: string): PayRunView {
  const view = new URLSearchParams(search).get("view");
  return view === "historical" || view === "all" ? view : "active";
}

const viewLabels = {
  active: "Active",
  historical: "Historical",
  all: "All",
} satisfies Record<PayRunView, string>;

/** The search for `view`'s first page, keeping the rest of `search`. */
function searchFor(search: string, view: PayRunView) {
  const params = new URLSearchParams(search);
  params.delete("page");
  if (view === "active") params.delete("view");
  else params.set("view", view);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * The page the search asks for (`?page=`, 10 to a page) of the Pay runs
 * the User may see in the view it asks for, narrowed by the filters it
 * keeps, the Pay group among them, and what the User's filters can offer.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const view = viewOf(url.search);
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
  return { view, filters, filterOptions, payRuns, ...paged };
}

export function meta() {
  return [{ title: "Pay runs" }];
}

/**
 * The Pay runs Section, Track's landing page: the Pay runs column, under
 * its Active and Historical switch, Active by default, each named by its
 * Pay group and Legal Entity, with its Cycle kind, Pay date, status,
 * Overdue badge once it is, Archived badge under an Archived parent and
 * next open Milestone, 10 to a page under a Pager, beside the Pay run
 * selected, if any, under the
 * filters (`PayRunFilterBar`), which say “No pay runs match.” with a link
 * to clear them when they leave none. Narrow, it shows only one of them.
 * With none to show in Active, the same “No pay runs to track yet.” for
 * every role, in place of the list, so it says nothing of other Accounts.
 */
export default function PayRuns({ loaderData }: Route.ComponentProps) {
  const { payRuns, total, page, pages, view, filters, filterOptions } =
    loaderData;
  // Any Pay run's change may move the list, and the page beside it.
  useNudges({ kinds: ["pay-run"] });
  const { payGroupId } = filters;
  const { pathname, search } = useLocation();
  const selected = pathname.replace(/\/$/, "") !== "/pay-runs";
  const filtered = isFiltered(filters);

  // A Pay run's address still gets its page, which says it's not found.
  // With none at all to see, filtered or not, it says nothing of others'.
  if (
    total === 0 &&
    !selected &&
    ((view === "active" && !filtered) || !filterOptions.held)
  ) {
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
            Back to {payRuns[0]?.payGroup.name ?? "the pay group"}
          </Link>
        )}
        <div
          role="group"
          aria-label="Pay runs view"
          className="flex w-fit gap-1 rounded-md bg-muted p-1 text-sm"
        >
          {(payGroupId
            ? (["active", "historical", "all"] as const)
            : (["active", "historical"] as const)
          ).map((each) => (
            <Link
              key={each}
              to={{ pathname, search: searchFor(search, each) }}
              aria-current={each === view ? "page" : undefined}
              className={cn(
                "rounded-sm px-3 py-1 text-muted-foreground",
                each === view && "bg-background font-medium text-foreground",
              )}
            >
              {viewLabels[each]}
            </Link>
          ))}
        </div>
        <PayRunFilterBar filters={filters} options={filterOptions} />
        {total === 0 &&
          (filtered ? (
            <p className="text-sm text-muted-foreground">
              No pay runs match.{" "}
              <Link
                to={{ pathname, search: searchWith(search, { payGroupId }) }}
                className="text-foreground underline underline-offset-4"
              >
                Clear filters
              </Link>
            </p>
          ) : view !== "historical" ? (
            <NoPayRuns />
          ) : (
            <p className="text-sm text-muted-foreground">
              No historical pay runs yet.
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
                  <span data-field className="text-sm text-muted-foreground">
                    Next: {payRun.nextMilestone.name},{" "}
                    {formatDate(payRun.nextMilestone.plannedDate)}
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        {total > 0 && (
          // Previous and Next keep the path, so the selection stays open.
          <Pager
            page={page}
            pages={pages}
            href={(to) => pathname + searchForPage(search, to)}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        )}
      </section>
      <section
        aria-label="Selected pay run"
        className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
