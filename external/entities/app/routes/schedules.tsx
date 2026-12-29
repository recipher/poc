import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { NavLink } from "react-router";

import { ListSection } from "../components/list-section";
import { entitiesDataContext } from "../data/legal-entities.server";
import { listFilter } from "../lib/legal-entity-access.server";
import {
  scheduleListSearchOf,
  scheduleSearchFor,
  schedulesPath,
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
  const search = useScheduleSearch();
  const navigateList = useScheduleListNavigate();
  const listSearch = { query, archived, page, size };

  return (
    <ListSection
      label="Schedules"
      selectedLabel="Selected pay group"
      things="legal entities"
      path={schedulesPath}
      list={listSearch}
      pages={pages}
      searchFor={scheduleSearchFor}
      empty={legalEntities.length === 0}
      filters={
        <SearchInput
          label="Search legal entities"
          placeholder="Legal name"
          value={query}
          onSearch={(changed) => navigateList({ query: changed })}
        />
      }
    >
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
                    to={{ pathname: `${schedulesPath}/${payGroup.id}`, search }}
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
    </ListSection>
  );
}
