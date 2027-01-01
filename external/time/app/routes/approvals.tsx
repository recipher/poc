import { Pager } from "@poc/ui/components/pager";
import { SearchInput } from "@poc/ui/components/search-input";
import { cn } from "@poc/ui/lib/utils";
import { useState } from "react";
import { NavLink, Outlet, useParams } from "react-router";

import { TimePage } from "../components/time-header";
import { approvalsDataContext } from "../data/approvals.server";
import {
  approvalAccountsOf,
  hasApprovals,
} from "../lib/approval-access.server";
import { sectionPaths } from "../lib/sections";
import { notPermitted } from "../lib/sections.server";

import type { Route } from "./+types/approvals";

export async function loader({ context }: Route.LoaderArgs) {
  if (!(await hasApprovals(context))) notPermitted();
  return {
    accounts: await context
      .get(approvalsDataContext)
      .listAccounts(await approvalAccountsOf(context)),
  };
}

export function meta() {
  return [{ title: "Approvals" }];
}

type ListedAccount = Route.ComponentProps["loaderData"]["accounts"][number];

const perPage = 10;

function followsText({ archived, ownSteps }: ListedAccount) {
  if (archived) return "Archived, so on the default";
  if (ownSteps === null) return "Default";
  return `Its own, ${ownSteps} ${ownSteps === 1 ? "step" : "steps"}`;
}

/** Below `md` it shows the list or the Account chosen, as Policies does. */
export default function Approvals({ loaderData }: Route.ComponentProps) {
  const { accounts } = loaderData;
  const { accountId } = useParams();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(() =>
    Math.max(
      1,
      Math.ceil(
        (accounts.findIndex(({ id }) => id === accountId) + 1) / perPage,
      ),
    ),
  );
  const wanted = query.trim().toLowerCase();
  const shown = accounts.filter(({ name }) =>
    name.toLowerCase().includes(wanted),
  );
  const pages = Math.max(1, Math.ceil(shown.length / perPage));
  const current = Math.min(page, pages);

  return (
    <TimePage className="flex flex-1 flex-col gap-6 p-6 md:flex-row md:py-0">
      {accounts.length > 1 && (
        <nav
          aria-label="Accounts"
          className={cn(
            "flex flex-col gap-3 md:flex md:w-list-column md:shrink-0 md:border-r md:py-6 md:pr-6",
            accountId && "hidden",
          )}
        >
          <SearchInput
            label="Search Accounts"
            placeholder="Account"
            value={query}
            onSearch={(typed) => {
              setQuery(typed);
              setPage(1);
            }}
          />
          {shown.length === 0 ? (
            <p className="px-3 text-sm text-muted-foreground">
              No Accounts match{" "}
              <strong className="font-semibold text-foreground">{query}</strong>
              .
            </p>
          ) : (
            <ul className="flex flex-col gap-1">
              {shown
                .slice((current - 1) * perPage, current * perPage)
                .map((account) => (
                  <li key={account.id}>
                    <NavLink
                      to={`${sectionPaths.approvals}/${account.id}`}
                      className={({ isActive }) =>
                        cn(
                          "flex flex-col rounded-md px-3 py-2 text-sm hover:bg-muted/60",
                          isActive && "bg-muted",
                        )
                      }
                    >
                      <span className="truncate font-medium">
                        {account.name}
                      </span>
                      <span className="text-muted-foreground">
                        {followsText(account)}
                      </span>
                    </NavLink>
                  </li>
                ))}
            </ul>
          )}
          {pages > 1 && (
            <Pager
              label="Pages of Accounts"
              page={current}
              pages={pages}
              size={perPage}
              total={shown.length}
              href={String}
              renderLink={({ href, ...props }) => (
                <button
                  type="button"
                  {...props}
                  onClick={() => setPage(Number(href))}
                />
              )}
            />
          )}
        </nav>
      )}
      <div className="min-w-0 flex-1 md:py-6">
        <Outlet
          context={{ several: accounts.length > 1 } satisfies ApprovalsOutlet}
        />
      </div>
    </TimePage>
  );
}

export interface ApprovalsOutlet {
  /** Whether the User has a list of Accounts to go back to. */
  several: boolean;
}
