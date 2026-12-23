import { useNudges } from "@poc/nudge/react-router";
import { ArchivedBadge } from "@poc/ui/components/archived-badge";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@poc/ui/components/select";
import { Switch } from "@poc/ui/components/switch";
import { cn } from "@poc/ui/lib/utils";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router";

import { NoPayRuns } from "../components/no-pay-runs";
import { PayRunStatusBadge } from "../components/pay-run-badges";
import {
  type PayGroupListSearch,
  payFrequencyName,
  payGroupSearchFor,
  payGroupSearchOf,
} from "../lib/pay-groups";
import { askedPageOf, pageOfList, searchForPage } from "../lib/list-page";
import { readTrack } from "../lib/track-data.server";

import type { Route } from "./+types/pay-groups";

/** A dropdown's value for no filter. */
const all = "all";

/**
 * The page the search asks for (`?page=`, 10 to a page) of the Pay groups
 * the User may see that match it, and the Accounts and Legal Entities its
 * dropdowns offer.
 */
export async function loader({ url, context }: Route.LoaderArgs) {
  // `url`, not `request.url`, which ends `.data` on a client-side navigation.
  const search = payGroupSearchOf(url.search);
  const { payGroups: found, ...options } = await readTrack(context, (track) =>
    track.listPayGroups(search),
  );
  const { items: payGroups, ...paged } = pageOfList(
    found,
    askedPageOf(url.search),
  );
  return { search, payGroups, ...paged, ...options };
}

export function meta() {
  return [{ title: "Pay groups" }];
}

/**
 * The Pay groups Section: the Pay groups Track holds a Pay run of, by
 * name, searched by name and filtered by Account (offered only to a User
 * who sees more than one) and Legal Entity, each with its Legal Entity, Pay
 * frequency and latest Pay run's status, its Archived ones only once Show
 * archived is on, 10 to a page under a Pager, beside the Pay group
 * selected, if any. Narrow, it shows
 * only one of them. With none to show at all, the same “No pay runs to
 * track yet.” for every role.
 */
export default function PayGroups({ loaderData }: Route.ComponentProps) {
  const { search, payGroups, total, page, pages, accounts, legalEntities } =
    loaderData;
  // Any Pay run's change may move a Pay group's latest status.
  useNudges({ kinds: ["pay-run"] });
  const { pathname, search: query } = useLocation();
  const navigate = useNavigate();
  const selected = pathname.replace(/\/$/, "") !== "/pay-groups";
  const filtered =
    search.query.trim() !== "" ||
    search.accountId !== undefined ||
    search.legalEntityId !== undefined;
  const searchWith = (changes: Partial<PayGroupListSearch>) =>
    navigate({
      pathname,
      search: payGroupSearchFor({ ...search, ...changes }),
    });

  // A Pay group's address still gets its page, which says it's not found.
  if (total === 0 && !selected && !filtered && !search.archived) {
    return (
      <main className="flex flex-1 flex-col px-6">
        <NoPayRuns />
      </main>
    );
  }

  return (
    <main className="flex flex-1 flex-col gap-6 px-6 md:flex-row">
      <section
        aria-label="Pay groups"
        className={cn(
          "flex flex-col gap-4 py-6 md:flex md:w-list-column md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <SearchInput
          label="Search pay groups"
          placeholder="Pay group or legal entity name"
          value={search.query}
          onSearch={(changed) => searchWith({ query: changed })}
        />
        {accounts.length > 1 && (
          <Select
            value={search.accountId ?? all}
            onValueChange={(picked) =>
              searchWith({ accountId: picked === all ? undefined : picked })
            }
          >
            <SelectTrigger aria-label="Account" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={all}>All accounts</SelectItem>
              {accounts.map((account) => (
                <SelectItem key={account.id} value={account.id}>
                  {account.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Select
          value={search.legalEntityId ?? all}
          onValueChange={(picked) =>
            searchWith({ legalEntityId: picked === all ? undefined : picked })
          }
        >
          <SelectTrigger aria-label="Legal entity" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={all}>All legal entities</SelectItem>
            {legalEntities.map((legalEntity) => (
              <SelectItem key={legalEntity.id} value={legalEntity.id}>
                {legalEntity.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <label className="ml-auto flex items-center gap-2 text-xs text-muted-foreground">
          <Switch
            checked={search.archived}
            onCheckedChange={(archived) => searchWith({ archived })}
          />
          Show archived
        </label>
        {total === 0 ? (
          <p className="text-sm text-muted-foreground">
            {search.query.trim() ? (
              <>
                No pay groups match{" "}
                <strong className="font-semibold text-foreground">
                  {search.query.trim()}
                </strong>
                .
              </>
            ) : (
              "No pay groups."
            )}
          </p>
        ) : (
          <ul aria-label="Pay groups" className="flex flex-col gap-1">
            {payGroups.map((payGroup) => (
              <li key={payGroup.id}>
                <NavLink
                  to={{ pathname: `/pay-groups/${payGroup.id}`, search: query }}
                  className={({ isActive }) =>
                    cn(
                      "flex flex-col rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <span data-field className="truncate font-medium">
                    {payGroup.name}
                  </span>
                  <span className="flex gap-3 text-sm text-muted-foreground">
                    <span data-field className="truncate">
                      {payGroup.legalEntity?.name ?? "Unknown legal entity"}
                    </span>
                    <span data-field>
                      {payFrequencyName(payGroup.frequency)}
                    </span>
                  </span>
                  <span className="flex flex-wrap items-center gap-2">
                    <PayRunStatusBadge
                      data-field
                      status={payGroup.latestStatus}
                    />
                    {payGroup.archived && <ArchivedBadge data-field />}
                  </span>
                </NavLink>
              </li>
            ))}
          </ul>
        )}
        {total > 0 && (
          // Previous and Next keep the path, so the selection stays open.
          <Pager
            page={page}
            pages={pages}
            href={(to) => pathname + searchForPage(query, to)}
            renderLink={({ href, ...props }) => (
              <Link to={href} preventScrollReset {...props} />
            )}
          />
        )}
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
