import { Badge } from "@poc/ui/components/badge";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { NavLink } from "react-router";

import { ListSection } from "../components/list-section";
import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetListSearchOf,
  milestoneSetSearchFor,
  milestoneSetsPath,
  useMilestoneSetListNavigate,
  useMilestoneSetSearch,
} from "../lib/milestone-set-search";
import {
  milestoneSetKindNames,
  milestoneSetKinds,
  milestoneSetPoolNames,
  milestoneSetPoolOf,
  milestoneSetPools,
  poolOf,
} from "../lib/milestone-sets";

import type { Route } from "./+types/milestone-sets";

/** A filter dropdown's value for every Milestone set. */
const all = "all";

/**
 * The list's page of Milestone sets, searched, filtered by Pay frequency,
 * or to the Off-cycle pool, and kind and paged as the query says.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  await requireAdministrator(context);
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = milestoneSetListSearchOf(url.search);
  const page = await context
    .get(entitiesDataContext)
    .searchMilestoneSets(list.query, list);
  return { ...list, ...page };
}

export function meta() {
  return [{ title: "Milestone Sets" }];
}

/**
 * The Milestone sets column beside the Milestone set selected, if any, as
 * the other sections lay themselves out. Narrow, it shows only one of
 * them: the list at `/milestones`, the rest below it.
 */
export default function MilestoneSets({ loaderData }: Route.ComponentProps) {
  const { query, frequency, kind, archived, size, milestoneSets, page, pages } =
    loaderData;
  const search = useMilestoneSetSearch();
  const navigateList = useMilestoneSetListNavigate();
  const listSearch = { query, frequency, kind, archived, page, size };

  return (
    <ListSection
      label="Milestone Sets"
      selectedLabel="Selected milestone set"
      things="milestone sets"
      path={milestoneSetsPath}
      list={listSearch}
      pages={pages}
      searchFor={milestoneSetSearchFor}
      empty={milestoneSets.length === 0}
      filters={
        <>
          <SearchInput
            label="Search milestone sets"
            placeholder="Name"
            value={query}
            onSearch={(changed) => navigateList({ query: changed })}
          />
          <div className="flex gap-2">
            <Select
              value={frequency ?? all}
              onValueChange={(picked) =>
                navigateList({ frequency: milestoneSetPoolOf(picked) })
              }
            >
              <SelectTrigger
                aria-label="Pay frequency"
                className="w-full min-w-0"
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={all}>All frequencies</SelectItem>
                {/* Each Pay frequency, then the Off-cycle pool, a group of its own. */}
                {milestoneSetPools.map((each) => (
                  <SelectItem key={each} value={each}>
                    {milestoneSetPoolNames[each]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={kind ?? all}
              onValueChange={(picked) =>
                navigateList({
                  kind: milestoneSetKinds.find((each) => each === picked),
                })
              }
            >
              <SelectTrigger aria-label="Kind" className="w-36 shrink-0">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={all}>All kinds</SelectItem>
                {milestoneSetKinds.map((each) => (
                  <SelectItem key={each} value={each}>
                    {milestoneSetKindNames[each]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </>
      }
    >
      <ul aria-label="Milestone sets" className="flex flex-col gap-1">
        {milestoneSets.map((set) => (
          <li key={set.id}>
            <NavLink
              to={{ pathname: `${milestoneSetsPath}/${set.id}`, search }}
              className={({ isActive }) =>
                cn(
                  "flex flex-col rounded-md px-3 py-2 hover:bg-muted",
                  isActive && "bg-muted",
                )
              }
            >
              <span className="flex min-w-0 items-center gap-2">
                <span data-name className="truncate font-medium">
                  {set.name}
                </span>
                {set.isDefault && <Badge variant="secondary">Default</Badge>}
              </span>
              <span className="text-sm text-muted-foreground">
                {milestoneSetPoolNames[poolOf(set.frequency)]} ·{" "}
                {milestoneSetKindNames[set.kind]} · Version {set.latestVersion}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </ListSection>
  );
}
