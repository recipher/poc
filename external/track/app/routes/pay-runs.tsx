import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { NoPayRuns } from "../components/no-pay-runs";
import { OverdueBadge, PayRunStatusBadge } from "../components/pay-run-badges";
import type { PayRunView } from "../data/track.server";
import { readTrack } from "../lib/track-data.server";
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

/** The Pay group the list keeps to, `?pay-group=<id>`, if any. */
function payGroupOf(search: string) {
  return new URLSearchParams(search).get("pay-group") || undefined;
}

const viewLabels = {
  active: "Active",
  historical: "Historical",
  all: "All",
} satisfies Record<PayRunView, string>;

/** The search for `view`, keeping the rest of `search`. */
function searchFor(search: string, view: PayRunView) {
  const params = new URLSearchParams(search);
  if (view === "active") params.delete("view");
  else params.set("view", view);
  const query = params.toString();
  return query ? `?${query}` : "";
}

/**
 * The Pay runs the User may see in the view the search asks for, of the
 * Pay group it keeps to, if any.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  const view = viewOf(url.search);
  const payGroupId = payGroupOf(url.search);
  return {
    view,
    payGroupId,
    payRuns: await readTrack(context, (track) =>
      track.listPayRuns({ view, payGroupId }),
    ),
  };
}

export function meta() {
  return [{ title: "Pay runs" }];
}

/**
 * The Pay runs Section, Track's landing page: the Pay runs column, under
 * its Active and Historical switch, Active by default, each named by its
 * Pay group and Legal Entity, with its Cycle kind, Pay date, status,
 * Overdue badge once it is and next open Milestone, beside the Pay run
 * selected, if any. Narrow, it shows only one of them. With none to show
 * in Active, the same "No pay runs to track yet." for every role, in
 * place of the list, so it says nothing of other Accounts.
 */
export default function PayRuns({ loaderData }: Route.ComponentProps) {
  const { payRuns, view, payGroupId } = loaderData;
  const { pathname, search } = useLocation();
  const selected = pathname.replace(/\/$/, "") !== "/pay-runs";

  // A Pay run's address still gets its page, which says it's not found.
  if (payRuns.length === 0 && !selected && view === "active") {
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
        {payRuns.length === 0 &&
          (view !== "historical" ? (
            <NoPayRuns />
          ) : (
            <p className="text-sm text-muted-foreground">
              No historical pay runs yet.
            </p>
          ))}
        <ul
          aria-label="Pay runs"
          className={cn(
            "flex flex-col gap-1",
            payRuns.length === 0 && "hidden",
          )}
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
