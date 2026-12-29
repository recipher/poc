import { Flag } from "@poc/ui/components/flag";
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
import { NavLink, redirect } from "react-router";

import { ListSection } from "../components/list-section";
import { offersBelongsTo } from "../data/legal-entity-access.server";
import { entitiesDataContext } from "../data/legal-entities.server";
import { listFilter } from "../lib/legal-entity-access.server";
import {
  legalEntitiesPath,
  listSearchOf,
  searchFor,
  useListNavigate,
  useListSearch,
} from "../lib/search";

import type { Route } from "./+types/legal-entities";

const all = "all";

export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const list = listSearchOf(url.search);
  const entities = context.get(entitiesDataContext);
  const filter = await listFilter(context);
  const { viewable } = filter;
  const internal = viewable === "all";
  const accounts = await entities.listAccounts(viewable);
  const { belongsTo } = list;
  if (
    belongsTo !== undefined &&
    !offersBelongsTo(belongsTo, viewable, accounts)
  ) {
    throw redirect(url.pathname + searchFor({ ...list, belongsTo: undefined }));
  }
  const found = await entities.searchLegalEntities(list.query, {
    ...list,
    ...filter,
  });
  return {
    ...list,
    internal,
    accounts,
    page: found.page,
    pages: found.pages,
    legalEntities: found.legalEntities.map(
      ({ id, legalName, country, belongsTo, operationsTeam, ...row }) => ({
        id,
        legalName,
        country,
        belongsTo:
          belongsTo?.name ??
          (row.employerOfRecord ? "Employer of record" : "Internal"),
        operationsTeam: operationsTeam?.name,
      }),
    ),
  };
}

export function meta() {
  return [{ title: "Legal Entities" }];
}

export default function LegalEntities({ loaderData }: Route.ComponentProps) {
  const {
    query,
    archived,
    size,
    belongsTo,
    internal,
    accounts,
    legalEntities,
    page,
    pages,
  } = loaderData;
  const search = useListSearch();
  const navigateList = useListNavigate();
  const listSearch = { query, archived, page, size, belongsTo };

  return (
    <ListSection
      label="Legal Entities"
      selectedLabel="Selected legal entity"
      things="legal entities"
      path={legalEntitiesPath}
      list={listSearch}
      pages={pages}
      searchFor={searchFor}
      empty={legalEntities.length === 0}
      filters={
        <>
          <SearchInput
            label="Search legal entities"
            placeholder="Legal name or registration number"
            value={query}
            onSearch={(changed) => navigateList({ query: changed })}
          />
          {/* With no Account of theirs, there's nothing but All to pick. */}
          {(internal || accounts.length > 0) && (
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
                    {account.archived
                      ? `${account.name} (archived)`
                      : account.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </>
      }
    >
      <ul aria-label="Legal Entities" className="flex flex-col gap-1">
        {legalEntities.map((legalEntity) => (
          <li key={legalEntity.id}>
            <NavLink
              to={{
                pathname: `${legalEntitiesPath}/${legalEntity.id}`,
                search,
              }}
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
                  {legalEntity.belongsTo}
                </span>
                {legalEntity.operationsTeam && (
                  <span
                    data-operations-team
                    className="truncate text-sm text-muted-foreground"
                  >
                    {legalEntity.operationsTeam}
                  </span>
                )}
              </span>
            </NavLink>
          </li>
        ))}
      </ul>
    </ListSection>
  );
}
