import { PlusIcon } from "@heroicons/react/16/solid";
import { Badge } from "@poc/ui/components/badge";
import { Button } from "@poc/ui/components/button";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { requireAdministrator } from "../lib/fga.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import {
  milestoneSetListSearchOf,
  milestoneSetSearchFor,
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

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const sets = archived ? "archived milestone sets" : "milestone sets";
  return query.trim() ? (
    <>
      No {sets} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${sets}.`
  );
}

/**
 * The Milestone sets column beside the Milestone set selected, if any, as
 * the other sections lay themselves out. Narrow, it shows only one of
 * them: the list at `/milestones`, the rest below it.
 */
export default function MilestoneSets({ loaderData }: Route.ComponentProps) {
  const { query, frequency, kind, archived, size, milestoneSets, page, pages } =
    loaderData;
  const { pathname } = useLocation();
  const search = useMilestoneSetSearch();
  const navigateList = useMilestoneSetListNavigate();
  const selected = pathname.replace(/\/$/, "") !== "/milestones";
  const listSearch = { query, frequency, kind, archived, page, size };

  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="milestone-sets-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="milestone-sets-heading" className="text-2xl font-semibold">
            Milestone Sets
          </h1>
          <Button size="sm" asChild>
            <Link to={{ pathname: "/milestones/new", search }}>
              <PlusIcon aria-hidden className="size-4" />
              Add
            </Link>
          </Button>
        </header>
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
        {milestoneSets.length > 0 ? (
          <ul aria-label="Milestone sets" className="flex flex-col gap-1">
            {milestoneSets.map((set) => (
              <li key={set.id}>
                <NavLink
                  to={{ pathname: `/milestones/${set.id}`, search }}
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
                    {set.isDefault && (
                      <Badge variant="secondary">Default</Badge>
                    )}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {milestoneSetPoolNames[poolOf(set.frequency)]} ·{" "}
                    {milestoneSetKindNames[set.kind]} · Version{" "}
                    {set.latestVersion}
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">
            {emptyMessage(query, archived)}
          </p>
        )}
        {/* Previous and Next keep the path, so the selection stays open. */}
        <Pager
          page={page}
          pages={pages}
          href={(to) =>
            pathname + milestoneSetSearchFor({ ...listSearch, page: to })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/milestones",
            search: milestoneSetSearchFor({
              ...listSearch,
              archived: !archived,
              page: 1,
            }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected milestone set"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
