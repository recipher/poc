import { Flag } from "@poc/ui/components/flag";
import { SearchInput } from "@poc/ui/components/search-input";
import { formatDate } from "@poc/ui/lib/date";
import { cn } from "@poc/ui/lib/utils";
import { NavLink, useLocation } from "react-router";

import { ListSection } from "../components/list-section";
import { entitiesDataContext } from "../data/legal-entities.server";
import { managedTeamsIn } from "../data/legal-entity-access.server";
import { listFilter, managesAny } from "../lib/legal-entity-access.server";
import {
  bulkGenerationsPath,
  scheduleListSearchOf,
  scheduleSearchFor,
  schedulesPath,
  useScheduleListNavigate,
  useOtherPayGroupSearch,
} from "../lib/schedule-search";

import type { Route } from "./+types/schedules";

export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = scheduleListSearchOf(url.search);
  const filter = await listFilter(context);
  const page = await context
    .get(entitiesDataContext)
    .searchSchedules(list.query, { ...list, ...filter });
  return { ...list, ...page, generates: managesAny(managedTeamsIn(filter)) };
}

export function meta() {
  return [{ title: "Schedules" }];
}

export default function Schedules({ loaderData }: Route.ComponentProps) {
  const {
    query,
    archived,
    size,
    legalEntities,
    page,
    pages,
    total,
    generates,
  } = loaderData;
  const search = useOtherPayGroupSearch();
  const location = useLocation();
  const navigateList = useScheduleListNavigate();
  // The options from the address: choosing one doesn't rerun the loader.
  const listSearch = {
    ...scheduleListSearchOf(location.search),
    query,
    archived,
    page,
    size,
  };

  return (
    <ListSection
      label="Schedules"
      selectedLabel="Selected Pay group"
      things="Legal Entities"
      path={schedulesPath}
      list={listSearch}
      pages={pages}
      total={total}
      searchFor={scheduleSearchFor}
      empty={legalEntities.length === 0}
      filters={
        <>
          <SearchInput
            label="Search Legal Entities"
            placeholder="Legal name"
            value={query}
            onSearch={(changed) => navigateList({ query: changed })}
          />
          {generates && (
            <NavLink
              to={{ pathname: bulkGenerationsPath, search }}
              className={({ isActive }) =>
                cn(
                  "rounded-md px-3 py-1.5 text-sm hover:bg-muted",
                  isActive && "bg-muted",
                )
              }
            >
              Recent Bulk generations
            </NavLink>
          )}
        </>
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
                      ? `${payGroup.name} (Archived)`
                      : payGroup.name}
                  </NavLink>
                  <p className="truncate pr-3 pl-11 text-xs text-muted-foreground">
                    {payGroup.liveTo
                      ? `Live to ${formatDate(payGroup.liveTo)}`
                      : "No Live Schedules"}
                    {payGroup.drafts > 0 && (
                      <span>
                        {` · ${payGroup.drafts} ${payGroup.drafts === 1 ? "Draft" : "Drafts"}`}
                      </span>
                    )}
                    {payGroup.outOfDate > 0 && (
                      <span className="text-destructive">
                        {` · ${payGroup.outOfDate} Out of date`}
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
