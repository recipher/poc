import { PlusIcon } from "@heroicons/react/16/solid";
import { BuildingOfficeIcon } from "@heroicons/react/20/solid";
import { FgaUnavailable } from "@poc/fga";
import { askFga, fgaContext, mayCreate } from "@poc/fga/react-router.server";
import { AppHeader } from "@poc/chrome/components/app-header";
import { Button } from "@poc/ui/components/button";
import { CouldntLoad, NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { cleared, inUse, showArchived } from "@poc/ui/patterns/filters";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { oneRecordOutlet, useAddressFilters } from "@poc/ui/react-router";
import { useNudges } from "@poc/nudge/react-router";
import type { ComponentProps, ReactNode } from "react";
import {
  Link,
  Outlet,
  redirect,
  useLocation,
  useParams,
  useRevalidator,
} from "react-router";

import { PlanBadge } from "../components/badges";
import { accountDataContext } from "../data/accounts.server";
import { accountNoun } from "../lib/noun";
import {
  type ListSearch,
  listSearchOf,
  listSearchOfRequest,
  narrowed,
  searchFor,
  useListSearch,
} from "../lib/search";

import type { Route } from "./+types/accounts";

/**
 * The Accounts FGA says the User may see (ADR 0035): an Administrator's
 * list is unfiltered, and anyone else's shows only their ids, searched,
 * filtered, counted and paged as before. With exactly one, Archived
 * included, the list goes straight to it, and its page and edit form show
 * it in the profile split, with no list (`@poc/ui`'s `useOneRecord`). When FGA doesn't answer and
 * nothing is cached, it lists nothing, hides Add and offers a retry: it
 * fails closed. Add Account, the App header's action, shows only with
 * `can_create` on `app:account`.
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
      coversNone: false,
      canCreate: false,
      accounts: [],
      page: 1,
      pages: 1,
      total: 0,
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
    coversNone:
      visible.length === 0 &&
      (await askFga(context, (asker) =>
        asker.check("app:account", "account_team_member"),
      )),
    canCreate: await mayCreate(context, "account"),
    ...(await accounts.searchAccounts(query, {
      visible,
      archived,
      page,
      size,
    })),
  };
}

export function meta() {
  return [{ title: "Accounts" }];
}

function Unavailable() {
  const revalidator = useRevalidator();
  return (
    <CouldntLoad
      noun={accountNoun}
      retrying={revalidator.state === "loading"}
      onRetry={() => void revalidator.revalidate()}
    />
  );
}

/**
 * The list of Accounts, beside the one chosen or the form open, if any. A User
 * who sees one Account gets it alone.
 */
export default function Accounts({ loaderData }: Route.ComponentProps) {
  // Added, changed, Archived and restored Accounts show without a reload.
  useNudges({ kinds: ["account"] });
  if (loaderData.view === "one") {
    return (
      <AccountPage>
        <Outlet context={oneRecordOutlet} />
      </AccountPage>
    );
  }
  return <AccountsList {...loaderData} />;
}

function AddAccountLink(props: Omit<ComponentProps<typeof Link>, "to">) {
  const search = useListSearch();
  return <Link {...props} to={{ pathname: "/accounts/new", search }} />;
}

/**
 * Account's page: its App header, "Account", with Add Account as its
 * action when `canCreate`, then `children` below the line, filling the
 * rest of the frame's height.
 */
function AccountPage({
  canCreate = false,
  children,
}: {
  canCreate?: boolean;
  children: ReactNode;
}) {
  return (
    <div className="flex min-h-svh flex-col">
      <AppHeader
        label="Account"
        action={
          canCreate && (
            <Button size="sm" asChild>
              <AddAccountLink>
                <PlusIcon aria-hidden className="size-4" />
                Add Account
              </AddAccountLink>
            </Button>
          )
        }
      />
      {children}
    </div>
  );
}

const offered = [showArchived];

function AccountsList({
  query,
  archived,
  size,
  unavailable,
  coversNone,
  canCreate,
  accounts,
  page,
  pages,
  total,
}: Extract<Route.ComponentProps["loaderData"], { view: "list" }>) {
  const { pathname } = useLocation();
  const current = useListSearch();
  const { id } = useParams();
  const shows =
    pathname === "/"
      ? "list"
      : /\/(new|edit)\/?$/.test(pathname)
        ? "form"
        : "record";
  const address = useAddressFilters();
  // Ahead of the rows while they load, which `list` says.
  const asked = listSearchOf(address.search);
  const search = searchFor(asked);
  const loading = search !== current;
  const list: ListSearch = { query, archived, page, size };
  // With no Accounts to see, a search or filter isn't why there are none.
  const noMatch = narrowed(list) && !coversNone;
  // Nothing to choose while there are none, or the list couldn't load.
  const choosable = !unavailable && (accounts.length > 0 || noMatch);

  return (
    <AccountPage canCreate={canCreate}>
      <ListAndDetail
        noun={accountNoun}
        shows={shows}
        selected={id}
        backHref={`/${search}`}
        search={{
          query: asked.query,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Name or Owner email",
        }}
        filters={{
          offered,
          values: { archived: asked.archived },
          onChange: address.change,
        }}
        rows={accounts.map((account) => ({
          id: account.id,
          href: `/accounts/${account.id}${search}`,
          title: account.name,
          country: account.country,
          details: [account.status],
          badges: <PlanBadge plan={account.plan} />,
        }))}
        loading={loading}
        empty={
          unavailable ? (
            <Unavailable />
          ) : noMatch ? (
            <NoMatch
              noun={accountNoun}
              query={query}
              filters={inUse(offered, { archived })}
              onClear={() => address.change({ q: "", ...cleared(offered) })}
            />
          ) : (
            <NothingYet
              icon={BuildingOfficeIcon}
              noun={accountNoun}
              {...(canCreate
                ? { renderAdd: (props) => <AddAccountLink {...props} /> }
                : coversNone && {
                    line: "Accounts appear here once your Account teams cover them.",
                  })}
            />
          )
        }
        paging={{
          page,
          // Only while it loads: an address past the last page shows the last.
          asked: loading ? asked.page : page,
          pages,
          size,
          total,
          // Previous and Next keep the path, so the Account stays open.
          href: (to) =>
            pathname + searchFor({ ...(loading ? asked : list), page: to }),
        }}
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link to={href} preventScrollReset={keepScroll} {...props} />
        )}
      >
        {(shows !== "list" || choosable) && <Outlet />}
      </ListAndDetail>
    </AccountPage>
  );
}
