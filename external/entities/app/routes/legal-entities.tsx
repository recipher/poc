import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, redirect, useLocation } from "react-router";

import { offersBelongsTo } from "../data/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { isAdministrator } from "../lib/fga.server";
import { viewableAccounts } from "../lib/legal-entity-access.server";
import {
  listSearchOf,
  searchFor,
  useListNavigate,
  useListSearch,
} from "../lib/search";

import type { Route } from "./+types/legal-entities";

/** The Belongs-to dropdown's value for every Legal Entity. */
const all = "all";

/**
 * The list's page of Legal Entities, searched, filtered by whom they belong
 * to and paged as the query says, Entities' Copy of Accounts, for the
 * Belongs-to dropdown, and whether the User is an Administrator, who alone
 * may add one. Only the Legal Entities, and the Accounts, the User may view
 * (ADR 0062): every one for an Administrator, and for anyone else their
 * Accounts', with the Internal ones employing their EOR workers, their
 * Employer of record (ADR 0064). A `belongsTo` that's no Account they
 * may view falls back to All, by going to the same page without it, as
 * does Internal for anyone but an Administrator.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = listSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const [viewable, administrator] = await Promise.all([
    viewableAccounts(context),
    isAdministrator(context),
  ]);
  const internal = viewable === "all";
  const accounts = await entities.listAccounts(viewable);
  const { belongsTo } = list;
  if (
    belongsTo !== undefined &&
    !offersBelongsTo(belongsTo, viewable, accounts)
  ) {
    throw redirect(url.pathname + searchFor({ ...list, belongsTo: undefined }));
  }
  return {
    ...list,
    // Only an Administrator adds a Legal Entity.
    administrator,
    internal,
    accounts,
    ...(await entities.searchLegalEntities(list.query, { ...list, viewable })),
  };
}

export function meta() {
  return [{ title: "Legal Entities" }];
}

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const legalEntities = archived ? "archived legal entities" : "legal entities";
  return query.trim() ? (
    <>
      No {legalEntities} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${legalEntities}.`
  );
}

/**
 * The Legal Entities column beside the Legal Entity selected, if any, as
 * Account lays out its list. Narrow, it shows only one of them: the list at
 * `/entities`, the rest below it.
 */
export default function LegalEntities({ loaderData }: Route.ComponentProps) {
  const {
    query,
    archived,
    size,
    belongsTo,
    administrator,
    internal,
    accounts,
    legalEntities,
    page,
    pages,
  } = loaderData;
  const { pathname } = useLocation();
  const search = useListSearch();
  const navigateList = useListNavigate();
  const selected = pathname.replace(/\/$/, "") !== "/entities";

  return (
    <main className="flex flex-1 flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="legal-entities-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="legal-entities-heading" className="text-2xl font-semibold">
            Legal Entities
          </h1>
          {administrator && (
            <Button size="sm" asChild>
              <Link to={{ pathname: "/entities/new", search }}>
                <PlusIcon aria-hidden className="size-4" />
                Add
              </Link>
            </Button>
          )}
        </header>
        <SearchInput
          label="Search legal entities"
          placeholder="Legal name or registration number"
          value={query}
          onSearch={(changed) => navigateList({ query: changed })}
        />
        <Select
          value={belongsTo ?? all}
          onValueChange={(picked) =>
            navigateList({ belongsTo: picked === all ? undefined : picked })
          }
        >
          <SelectTrigger aria-label="Belongs to" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={all}>All</SelectItem>
            {internal && <SelectItem value="internal">Internal</SelectItem>}
            {accounts.length > 0 && <SelectSeparator />}
            {accounts.map((account) => (
              <SelectItem key={account.id} value={account.id}>
                {account.archived ? `${account.name} (archived)` : account.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {legalEntities.length > 0 ? (
          <ul aria-label="Legal Entities" className="flex flex-col gap-1">
            {legalEntities.map((legalEntity) => (
              <li key={legalEntity.id}>
                <NavLink
                  to={{ pathname: `/entities/${legalEntity.id}`, search }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <Flag
                    country={legalEntity.country}
                    className="h-4 w-auto shrink-0"
                  />
                  <span className="flex min-w-0 flex-col">
                    <span data-legal-name className="truncate font-medium">
                      {legalEntity.legalName}
                    </span>
                    <span className="text-sm text-muted-foreground">
                      {legalEntity.belongsTo?.name ??
                        // Only their EOR workers' Employer of record is
                        // Internal to anyone else (ADR 0064).
                        (internal ? "Internal" : "Employer of record")}
                    </span>
                    {legalEntity.operationsTeam && (
                      <span
                        data-operations-team
                        className="truncate text-sm text-muted-foreground"
                      >
                        {legalEntity.operationsTeam.name}
                      </span>
                    )}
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
            pathname + searchFor({ query, archived, page: to, size, belongsTo })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/entities",
            search: searchFor({
              query,
              archived: !archived,
              page: 1,
              size,
              belongsTo,
            }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected legal entity"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
