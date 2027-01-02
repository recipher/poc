import { ArchivedBadge } from "@poc/ui/patterns/archived-badge";
import { NoMatch, NothingYet } from "@poc/ui/patterns/empty-state";
import { inUse, showArchived } from "@poc/ui/patterns/filters";
import { ListAndDetail } from "@poc/ui/patterns/list-and-detail";
import { useAddressFilters, useListLoading } from "@poc/ui/react-router";
import { BuildingOffice2Icon } from "@heroicons/react/20/solid";
import { Link, Outlet, useLocation, useParams } from "react-router";

import { TimeHeader, TimePage } from "../components/time-header";
import { approvalsDataContext } from "../data/approvals.server";
import {
  approvalAccountsOf,
  hasApprovals,
} from "../lib/approval-access.server";
import {
  accountsPage,
  type ApprovalsSearch,
  approvalsSearchFor,
  approvalsSearchOf,
} from "../lib/approvals-search";
import { accountNoun } from "../lib/nouns";
import { sectionPaths } from "../lib/sections";
import { notPermitted } from "../lib/sections.server";

import type { Route } from "./+types/approvals";

export async function loader({ request, params, context }: Route.LoaderArgs) {
  if (!(await hasApprovals(context))) notPermitted();
  const accounts = await context
    .get(approvalsDataContext)
    .listAccounts(await approvalAccountsOf(context));
  const search = approvalsSearchOf(new URL(request.url).search);
  return {
    /** With one Account there's nothing to choose, so no list. */
    several: accounts.length > 1,
    anyArchived: accounts.some(({ archived }) => archived),
    search,
    ...accountsPage(accounts, search, params.accountId),
  };
}

export function meta() {
  return [{ title: "Approvals" }];
}

type ListedAccount = Route.ComponentProps["loaderData"]["accounts"][number];

function followsText({ archived, ownSteps }: ListedAccount) {
  if (archived) return "Follows the default while it’s Archived";
  if (ownSteps === null) return "Default";
  return `Its own, ${ownSteps} ${ownSteps === 1 ? "Approval step" : "Approval steps"}`;
}

const valuesOf = ({ archived }: ApprovalsSearch) => ({ archived });

/** What an address asks the list for, to tell one list from another. */
const listed = (search: string) =>
  approvalsSearchFor(approvalsSearchOf(search));

export default function Approvals({ loaderData }: Route.ComponentProps) {
  const {
    several,
    anyArchived,
    search: list,
    accounts,
    page,
    pages,
    size,
    total,
  } = loaderData;
  const { pathname } = useLocation();
  const { accountId } = useParams();
  const address = useAddressFilters();
  // Ahead of the rows while they load, which `list` says.
  const asked = approvalsSearchOf(address.search);
  const kept = approvalsSearchFor(asked);
  const loading = useListLoading(address.search, listed);
  const offered = anyArchived || asked.archived ? [showArchived] : [];

  if (!several) {
    return (
      <TimePage className="flex flex-1 flex-col p-6">
        <Outlet />
      </TimePage>
    );
  }
  return (
    <>
      <TimeHeader />
      <ListAndDetail
        noun={accountNoun}
        shows={accountId ? "record" : "list"}
        selected={accountId}
        backHref={sectionPaths.approvals + kept}
        search={{
          query: asked.query,
          onSearch: (typed) => address.change({ q: typed.trim() }),
          placeholder: "Account",
        }}
        {...(offered.length > 0 && {
          filters: {
            offered,
            values: valuesOf(asked),
            onChange: address.change,
          },
        })}
        rows={accounts.map((account) => ({
          id: account.id,
          href: `${sectionPaths.approvals}/${account.id}${kept}`,
          title: account.name,
          details: [followsText(account)],
          badges: account.archived && <ArchivedBadge />,
        }))}
        loading={loading}
        empty={
          list.query.trim() || list.archived ? (
            <NoMatch
              noun={accountNoun}
              query={list.query}
              filters={inUse(offered, valuesOf(list))}
              onClear={() => address.change({ q: "", archived: undefined })}
            />
          ) : (
            <NothingYet icon={BuildingOffice2Icon} noun={accountNoun} />
          )
        }
        paging={{
          page,
          // Only while it loads: an address past the last page shows the last.
          asked: loading ? (asked.page ?? page) : page,
          pages,
          size,
          total,
          // Names the first page too: with none, it's the open Account's.
          href: (to) => pathname + approvalsSearchFor({ ...asked, page: to }),
        }}
        renderLink={({ href, ...props }, { keepScroll }) => (
          <Link to={href} preventScrollReset={keepScroll} {...props} />
        )}
      >
        <Outlet />
      </ListAndDetail>
    </>
  );
}
