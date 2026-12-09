import { PlusIcon } from "@heroicons/react/16/solid";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { useNudges } from "@poc/nudge/react-router";
import { Link, NavLink, Outlet, useLocation } from "react-router";

import { PlanBadge } from "../components/badges";
import { accountDataContext } from "../data/accounts.server";
import { mayCreateAccounts } from "../lib/account-actions.server";
import {
  listSearchOfRequest,
  searchFor,
  useListSearch,
  useSearch,
} from "../lib/search";

import type { Route } from "./+types/accounts";

export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, archived, page, size } = listSearchOfRequest(request);
  return {
    query,
    archived,
    size,
    canCreate: await mayCreateAccounts(context),
    ...(await context
      .get(accountDataContext)
      .searchAccounts(query, { archived, page, size })),
  };
}

/** What the list says when it lists nothing. */
function emptyMessage(query: string, archived: boolean) {
  const accounts = archived ? "archived accounts" : "accounts";
  return query.trim() ? (
    <>
      No {accounts} match{" "}
      <strong className="font-semibold text-foreground">{query}</strong>.
    </>
  ) : (
    `No ${accounts}.`
  );
}

export function meta() {
  return [{ title: "Accounts" }];
}

/**
 * The list of accounts beside the one selected or the form open, if any.
 * Narrow, it shows only one of them: the list at `/`, the rest at
 * `/accounts/…`.
 */
export default function Accounts({ loaderData }: Route.ComponentProps) {
  const { query, archived, size, canCreate, accounts, page, pages } =
    loaderData;
  const { pathname } = useLocation();
  const search = useListSearch();
  const selected = pathname !== "/";
  const onSearch = useSearch();
  // Added, changed, Archived and restored Accounts show without a reload.
  useNudges({ kinds: ["account"] });

  return (
    <main className="flex min-h-svh flex-col gap-6 p-6 md:flex-row">
      <section
        aria-labelledby="accounts-heading"
        className={cn(
          "flex flex-col gap-4 md:flex md:w-80 md:shrink-0 md:border-r md:pr-6",
          selected && "hidden",
        )}
      >
        <header className="flex items-center justify-between gap-4">
          <h1 id="accounts-heading" className="text-2xl font-semibold">
            Accounts
          </h1>
          {canCreate && (
            <Button size="sm" asChild>
              <Link to={{ pathname: "/accounts/new", search }}>
                <PlusIcon aria-hidden className="size-4" />
                Add
              </Link>
            </Button>
          )}
        </header>
        <SearchInput
          label="Search accounts"
          placeholder="Name or owner email"
          value={query}
          onSearch={onSearch}
        />
        {accounts.length > 0 ? (
          <ul className="flex flex-col gap-1">
            {accounts.map((account) => (
              <li key={account.id}>
                <NavLink
                  to={{ pathname: `/accounts/${account.id}`, search }}
                  className={({ isActive }) =>
                    cn(
                      "flex items-center justify-between gap-3 rounded-md px-3 py-2 hover:bg-muted",
                      isActive && "bg-muted",
                    )
                  }
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <Flag
                      country={account.country}
                      className="h-4 w-auto shrink-0"
                    />
                    <span className="flex flex-col">
                      <span className="font-medium">{account.name}</span>
                      <span className="text-sm text-muted-foreground">
                        {account.status}
                      </span>
                    </span>
                  </span>
                  <PlanBadge plan={account.plan} />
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
            pathname + searchFor({ query, archived, page: to, size })
          }
          renderLink={({ href, ...props }) => (
            <Link to={href} preventScrollReset {...props} />
          )}
        />
        <Link
          to={{
            pathname: "/",
            search: searchFor({ query, archived: !archived, page: 1, size }),
          }}
          className="self-start text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {archived ? "Hide archived" : "Show archived"}
        </Link>
      </section>
      <section
        aria-label="Selected account"
        className={cn("min-w-0 flex-1 md:block", !selected && "hidden")}
      >
        <Outlet />
      </section>
    </main>
  );
}
