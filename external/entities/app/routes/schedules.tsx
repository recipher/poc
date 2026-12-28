import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { entitiesDataContext } from "../data/legal-entities.server";
import { listFilter } from "../lib/legal-entity-access.server";
import {
  scheduleListSearchOf,
  scheduleSearchFor,
  useScheduleListNavigate,
  useScheduleSearch,
} from "../lib/schedule-search";

import type { Route } from "./+types/schedules";

/**
 * The list's page of Legal Entities, open or Archived, each with its Pay
 * groups, searched and paged as the query says: only those the User may
 * view (ADR 0062), every one for an Administrator, and for a Payroll
 * provider's member those with a Pay group it runs, with only those Pay
 * groups and none of their Drafts (ADR 0110).
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = scheduleListSearchOf(url.search);
  const filter = await listFilter(context);
  const page = await context
    .get(entitiesDataContext)
    .searchSchedules(list.query, { ...list, ...filter });
  return { ...list, ...page };
}

export function meta() {
  return [{ title: "Schedules" }];
}

/**
 * The Schedules column, the Legal Entities each with its Pay groups nested
 * beneath, lined up with its legal name, beside the Pay group chosen, or
 * Generate, if either, as the other sections lay themselves out. Narrow,
 * it shows only one of them: the list at `/schedules`, the Pay group's
 * page or Generate without it.
 */
export default function Schedules({ loaderData }: Route.ComponentProps) {
  const { query, archived, size, legalEntities, page, pages } = loaderData;
  const { pathname } = useLocation();
  const search = useScheduleSearch();
  const navigateList = useScheduleListNavigate();
  const selected = pathname.replace(/\/$/, "") !== "/schedules";

  return (
    // The column starts at the line, its divider running from it down.
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        aria-label="Schedules"
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <SearchInput
          label="Search legal entities"
          placeholder="Legal name"
          value={query}
          onSearch={(changed) => navigateList({ query: changed })}
        />
        {legalEntities.length > 0 ? (
          <ul aria-label="Legal Entities" className="flex flex-col gap-3">
            {legalEntities.map((legalEntity) => (
              <li
                key={legalEntity.id}
                aria-label={legalEntity.legalName}
                className="flex flex-col gap-1"
              >
                <span className="flex items-center gap-3 px-3 text-sm font-medium">
                  <Flag
                    country={legalEntity.country}
                    className="h-4 w-5 shrink-0"
                  />
                  <span className="truncate">{legalEntity.legalName}</span>
                </span>
                <ul className="flex flex-col">
                  {legalEntity.payGroups.map((payGroup) => (
                    <li key={payGroup.id}>
                      {/* Indented past the flag, so it lines up with the legal name. */}
                      <NavLink
                        to={{ pathname: `/schedules/${payGroup.id}`, search }}
                        className={({ isActive }) =>
                          cn(
                            "block truncate rounded-md py-1.5 pr-3 pl-11 text-sm hover:bg-muted",
                            isActive && "bg-muted",
                          )
                        }
                      >
                        {payGroup.archived
                          ? `${payGroup.name} (archived)`
                          : payGroup.name}
                      </NavLink>
                      <p className="truncate pr-3 pl-11 text-xs text-muted-foreground">
                        {payGroup.liveTo
                          ? `Live to ${formatDate(payGroup.liveTo)}`
                          : "No live schedules"}
                        {payGroup.drafts > 0 && (
                          <span>
                            {` · ${payGroup.drafts} ${payGroup.drafts === 1 ? "draft" : "drafts"}`}
                          </span>
                        )}
                        {payGroup.outOfDate > 0 && (
                          <span className="text-destructive">
                            {` · ${payGroup.outOfDate} out of date`}
                          </span>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {query.trim() ? (
              <>
                No {archived ? "archived legal entities" : "legal entities"}{" "}
                match{" "}
                <strong className="font-semibold text-foreground">
                  {query}
                </strong>
                .
              </>
            ) : (
              `No ${archived ? "archived legal entities" : "legal entities"}.`
            )}
          </p>
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname + scheduleSearchFor({ query, archived, page: to, size })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/schedules",
            search: scheduleSearchFor({
              query,
              archived: !archived,
              page: 1,
              size,
            }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected pay group"
        className={cn("min-w-0 flex-1 py-6 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
