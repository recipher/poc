import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { NavLink, Outlet, useLocation } from "react-router";

import { NoPayRuns } from "../components/no-pay-runs";
import { readTrack } from "../lib/track-data.server";
import { cycleKindLabels } from "../lib/pay-runs";

import type { Route } from "./+types/pay-runs";

/** The Pay runs the User may see, by Pay date. */
export async function loader({ context }: Route.LoaderArgs) {
  return { payRuns: await readTrack(context, (track) => track.listPayRuns()) };
}

export function meta() {
  return [{ title: "Pay runs" }];
}

/**
 * The Pay runs Section, Track's landing page: the Pay runs column, each
 * named by its Pay group and Legal Entity, with its Cycle kind and Pay
 * date, beside the Pay run selected, if any. Narrow, it shows only one of
 * them. With none to show, the same "No pay runs to track yet." for every
 * role, in place of the list, so it says nothing of other Accounts.
 */
export default function PayRuns({ loaderData }: Route.ComponentProps) {
  const { payRuns } = loaderData;
  const { pathname, search } = useLocation();
  const selected = pathname.replace(/\/$/, "") !== "/pay-runs";

  // A Pay run's address still gets its page, which says it's not found.
  if (payRuns.length === 0 && !selected) {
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
        {payRuns.length === 0 && <NoPayRuns />}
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
