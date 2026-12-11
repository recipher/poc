import { PlusIcon } from "@heroicons/react/16/solid";
import { oneRecordOutlet } from "@poc/chrome/one-record";
import { FgaUnavailable } from "@poc/fga";
import { fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { Alert, AlertAction, AlertDescription } from "@poc/ui/components/alert";
import { Button } from "@poc/ui/components/button";
import { cn } from "@poc/ui/lib/utils";
import { Flag } from "@poc/ui/components/flag";
import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { useNudges } from "@poc/nudge/react-router";
import {
  Link,
  NavLink,
  Outlet,
  redirect,
  useLocation,
  useRevalidator,
} from "react-router";

import { PlanBadge } from "../components/badges";
// PROTOTYPE: the region prototype.
import { ListRowRegion } from "../components/prototype-region/location-display";
import { PrototypeSwitcher } from "../components/prototype-region/prototype-switcher";
import {
  usePrototypeRegion,
  usePrototypeVariant,
  type Variant,
} from "../components/prototype-region/store";
import { accountDataContext } from "../data/accounts.server";
import {
  listSearchOfRequest,
  searchFor,
  useListSearch,
  useSearch,
} from "../lib/search";

import type { Route } from "./+types/accounts";

/**
 * The Accounts FGA says the User may see (ADR 0035): an Administrator's
 * list is unfiltered, and anyone else's shows only their ids, searched,
 * filtered, counted and paged as before. With exactly one, Archived
 * included, the list goes straight to it, and its page and edit form show
 * it in the profile split, with no list (`@poc/chrome`'s `useOneRecord`). When FGA doesn't answer and
 * nothing is cached, it lists nothing, hides Add and offers a retry: it
 * fails closed. Add shows only with `can_create` on `app:account`.
 */
export async function loader({ request, context }: Route.LoaderArgs) {
  const { query, archived, page, size } = listSearchOfRequest(request);
  const accounts = context.get(accountDataContext);
  let visible;
  try {
    visible = await accounts.viewableAccounts(context.get(fgaContext));
  } catch (error) {
    if (!(error instanceof FgaUnavailable)) throw error;
    return {
      view: "list" as const,
      query,
      archived,
      size,
      unavailable: true,
      canCreate: false,
      accounts: [],
      page: 1,
      pages: 1,
    };
  }
  // Decided from the ids alone. From the list itself it goes to the one
  // Account; on its page or edit form, there's no list beside it.
  const [only, ...others] = visible === "all" ? [] : visible;
  if (only !== undefined && others.length === 0) {
    if (new URL(request.url).pathname === "/") {
      throw redirect(`/accounts/${only}`);
    }
    return { view: "one" as const };
  }
  return {
    view: "list" as const,
    query,
    archived,
    size,
    unavailable: false,
    canCreate: await mayCreate(context, "account"),
    ...(await accounts.searchAccounts(query, {
      visible,
      archived,
      page,
      size,
    })),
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

/** In place of the list while FGA doesn’t answer: no rows, and a retry. */
function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <Alert>
      <AlertDescription>
        Account couldn’t check which Accounts you can see. Try again in a
        moment.
      </AlertDescription>
      <AlertAction>
        <Button
          size="sm"
          variant="outline"
          disabled={revalidator.state === "loading"}
          onClick={() => void revalidator.revalidate()}
        >
          Try again
        </Button>
      </AlertAction>
    </Alert>
  );
}

/**
 * The list of accounts beside the one selected or the form open, if any.
 * Narrow, it shows only one of them: the list at `/`, the rest at
 * `/accounts/…`.
 */
export default function Accounts({ loaderData }: Route.ComponentProps) {
  // Added, changed, Archived and restored Accounts show without a reload.
  useNudges({ kinds: ["account"] });
  if (loaderData.view === "one") {
    return (
      <>
        <Outlet context={oneRecordOutlet} />
        <PrototypeSwitcher />
      </>
    );
  }
  return (
    <>
      <AccountsList {...loaderData} />
      <PrototypeSwitcher />
    </>
  );
}

/** The list, beside the Account selected or the form open, if any. */
function AccountsList({
  query,
  archived,
  size,
  unavailable,
  canCreate,
  accounts,
  page,
  pages,
}: Extract<Route.ComponentProps["loaderData"], { view: "list" }>) {
  const { variant } = usePrototypeVariant();
  const { pathname } = useLocation();
  const search = useListSearch();
  const selected = pathname !== "/";
  const onSearch = useSearch();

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
        {unavailable ? (
          <Unavailable />
        ) : accounts.length > 0 ? (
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
                        <RowRegion account={account} variant={variant} />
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

/** PROTOTYPE: a row's made-up region, for the variants that show it. */
function RowRegion({
  account,
  variant,
}: {
  account: Parameters<typeof usePrototypeRegion>[0];
  variant: Variant;
}) {
  const region = usePrototypeRegion(account);
  return <ListRowRegion variant={variant} region={region} />;
}
