import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { ListPager } from "../components/list-pager";
import { NoPayRuns } from "../components/no-pay-runs";
import { PartyNames } from "../components/party-names";
import { PayRunFilterBar } from "../components/pay-run-filters";
import { ProgressPrototype } from "../components/progress-prototype/prototype";
import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import type { PayRunView } from "../data/track.server";
import { askedPageOf, firstPage, pageOfList } from "../lib/list-page";
import { readTrack } from "../lib/track-data.server";
import { filtersOf, isFiltered, searchWith } from "../lib/pay-run-filters";
import { cycleKindLabels } from "../lib/pay-runs";

import type { Route } from "./+types/pay-runs";

function viewOf(search: string): PayRunView {
  const view = new URLSearchParams(search).get("view");
  return view === "historical" || view === "all" ? view : "active";
}

const viewLabels = {
  active: "Active",
  historical: "Historical",
  all: "All",
} satisfies Record<PayRunView, string>;

function searchFor(search: string, view: PayRunView) {
  const params = firstPage(new URLSearchParams(search));
  if (view === "active") params.delete("view");
  else params.set("view", view);
  const query = params.toString();
  return query ? `?${query}` : "";
}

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
  // PROTOTYPE, never merge to main: `?variant=` shows a progress view, which
  // needs the Milestones of every Pay run near today.
  const near = (payDate: string) =>
    Math.abs(Date.parse(payDate) - Date.now()) < 60 * 86_400_000;
  const progress =
    import.meta.env.DEV && url.searchParams.has("variant")
      ? await readTrack(context, async (track) => {
          const all = await track.listPayRuns({ view: "all" });
          const read = await Promise.all(
            all
              .filter(
                ({ payDate, status, overdue }) =>
                  status !== "cancelled" && (near(payDate) || overdue),
              )
              .map(({ id }) => track.readPayRun(id)),
          );
          return read.filter((payRun) => payRun !== undefined);
        })
      : null;
  return { view, filters, filterOptions, payRuns, progress, ...paged };
}

export function meta() {
  return [{ title: "Pay runs" }];
}

export default function PayRuns({ loaderData }: Route.ComponentProps) {
  const { payRuns, total, page, pages, view, filters, filterOptions } =
    loaderData;
  // Any Pay run's change may move the list, and the page beside it.
  useNudges({ kinds: ["pay-run"] });
  const { payGroupId } = filters;
  const { pathname, search } = useLocation();
  const progressParams = new URLSearchParams(search);
  progressParams.set("variant", "A");
  const progressSearch = `?${progressParams}`;
  const selected = pathname.replace(/\/$/, "") !== "/pay-runs";
  const filtered = isFiltered(filters);

  if (loaderData.progress && !selected) {
    return <ProgressPrototype live={loaderData.progress} />;
  }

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
        {/* PROTOTYPE: the way to the progress view. */}
        {import.meta.env.DEV && (
          <div className="flex w-fit gap-1 rounded-md bg-muted p-1 text-sm">
            <Link
              to={{ pathname: "/pay-runs", search: progressSearch }}
              className="rounded-sm px-3 py-1 text-muted-foreground"
            >
              Progress
            </Link>
            <span className="rounded-sm bg-background px-3 py-1 font-medium">
              List
            </span>
          </div>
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
                {payRun.nextMilestone?.parties && (
                  <span className="text-sm text-muted-foreground">
                    Parties:{" "}
                    <PartyNames
                      parties={payRun.nextMilestone.parties}
                      records={payRun}
                    />
                  </span>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
        {total > 0 && <ListPager page={page} pages={pages} />}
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
